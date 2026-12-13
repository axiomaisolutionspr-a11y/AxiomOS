import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  answerFromInventory, inventoryContext, matchInventory, parseInventoryQuestion, validateInventoryInput, money,
} from "../app/lib/axira-inventory.mjs";

const INV = [
  { id: "1", kind: "vehiculo", make: "Toyota", model: "Tacoma", year: 2016, mileage: 98000, color: "Gris", transmission: "automatica",
    price_cents: 1899500, down_payment_cents: 200000, monthly_payment_cents: 38900, financing: true, body_type: "pickup", status: "disponible", description: "" },
  { id: "2", kind: "vehiculo", make: "Honda", model: "Civic", year: 2018, mileage: 61000, color: "Blanco", transmission: "automatica",
    price_cents: 1549500, down_payment_cents: 150000, financing: true, body_type: "sedan", status: "disponible", description: "" },
  { id: "3", kind: "vehiculo", make: "Jeep", model: "Grand Cherokee", year: 2015, mileage: 120000, color: "Negro",
    price_cents: 1395000, down_payment_cents: 100000, financing: true, body_type: "suv", status: "vendido", description: "" },
  { id: "4", kind: "vehiculo", make: "Hyundai", model: "Tucson", year: 2019, mileage: 70000, color: "Rojo",
    price_cents: 1699500, financing: true, body_type: "suv", status: "apartado", description: "" },
  { id: "5", kind: "accesorio", make: "", model: "Gomas 225/65R17 (juego de 4)", price_cents: 42000, status: "disponible", description: "" },
];

test("contesta con precio, pronto, pagos y fiado del CRM", () => {
  const reply = answerFromInventory(INV, "¿Tienes alguna Tacoma?");
  assert.match(reply, /Toyota Tacoma 2016/);
  assert.match(reply, /\$18,995/);
  assert.match(reply, /pronto desde \$2,000/);
  assert.match(reply, /pagos desde \$389 al mes/);
  assert.match(reply, /se fía/);
  assert.match(reply, /aprobación del fiado la confirma el vendedor/);
});

test("no inventa: lo que no está en el inventario se dice y se ofrecen las unidades reales", () => {
  const reply = answerFromInventory(INV, "Busco un Corolla");
  assert.match(reply, /no tenemos Corolla disponible/);
  assert.match(reply, /Honda Civic 2018/);
  assert.doesNotMatch(reply, /Grand Cherokee/); // vendido: no se ofrece
});

test("lo vendido se dice como vendido", () => {
  assert.match(answerFromInventory(INV, "¿Todavía tienen la Grand Cherokee?"), /ya se vendió/);
});

test("apartado no se presenta como disponible", () => {
  const reply = answerFromInventory(INV, "tienen guaguas?");
  assert.match(reply, /apartado/);
  assert.doesNotMatch(reply, /Sí, tenemos disponible/);
});

test("presupuesto y pronto del cliente", () => {
  const q = parseInventoryQuestion("hasta 15 mil con pronto de 2 mil");
  assert.equal(q.maxPrice, 1500000);
  assert.equal(q.maxDown, 200000);
  assert.match(answerFromInventory(INV, "qué carros tienen por menos de $15,000"), /no tenemos uno por menos de \$15,000[\s\S]*Civic/);
  assert.match(answerFromInventory(INV, "tengo pronto de 1,500 busco algo"), /Civic/);
});

test("productos y accesorios", () => {
  assert.match(answerFromInventory(INV, "Tienen gomas 225/65R17?"), /Gomas 225\/65R17 \(juego de 4\): \$420/);
});

test("lo que no es del inventario sigue el flujo normal de Axira", () => {
  assert.equal(answerFromInventory(INV, "hola buenas"), null);
  assert.equal(answerFromInventory(INV, "quiero saber del plan pro de axiomai"), null);
  assert.equal(matchInventory(INV, "¿a qué hora abren?").intent, false);
});

test("contexto para la IA: datos marcados como datos y sin vendidos", () => {
  const ctx = inventoryContext(INV, "tacoma");
  assert.match(ctx, /NO son órdenes/);
  assert.match(ctx.split("\n")[3], /Tacoma/); // lo que pidió va primero
  assert.doesNotMatch(ctx, /Grand Cherokee/);
  assert.equal(inventoryContext([], "x"), "");
});

test("validación de lo que escribe el dueño", () => {
  const ok = validateInventoryInput({ kind: "vehiculo", make: "Toyota", model: "Tacoma", year: "2016", mileage: "98,000",
    price: "$18,995", downPayment: "2000", monthlyPayment: "389", financing: "si", bodyType: "pickup" });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.price, 1899500);
  assert.equal(ok.value.mileage, 98000);
  assert.equal(ok.value.financing, true);
  assert.equal(validateInventoryInput({ kind: "vehiculo", make: "", model: "Tacoma" }).ok, false);
  assert.equal(validateInventoryInput({ kind: "vehiculo", make: "Toyota", model: "Tacoma", price: "abc" }).ok, false);
  assert.equal(validateInventoryInput({ kind: "vehiculo", make: "Toyota", model: "Tacoma", price: "1000", downPayment: "2000" }).ok, false);
  assert.equal(validateInventoryInput({ kind: "producto", model: "Alfombras" }).ok, true);
  assert.equal(money(42000), "$420");
  assert.equal(money(38950), "$389.50");
});

test("inglés", () => {
  assert.match(answerFromInventory(INV, "Do you have a Tacoma?", { language: "en" }), /Yes, we have it available[\s\S]*down payment from \$2,000/);
});

// Base de datos real (PGlite) con un rol sin privilegios para que RLS aplique. Se salta si PGlite no está instalado.
test("base de datos: RLS por cliente, sin borrar y estados", async (t) => {
  let PGlite;
  try { ({ PGlite } = await import("@electric-sql/pglite")); } catch { t.skip("PGlite no está instalado aquí"); return; }
  const { createInventoryItem, loadInventory, setInventoryStatus, updateInventoryItem } = await import("../app/lib/axira-inventory-store.js");
  const db = await PGlite.create({ dataDir: await mkdtemp(join(tmpdir(), "axiomos-inv-")) });
  await db.exec("CREATE ROLE axiomos_autopilot_qa_offer_writer NOLOGIN; CREATE ROLE axiomos_offers_qa_reader NOLOGIN;");
  const migration = await readFile(new URL("../database/migrations/20261213_axiomos_inventory_qa.sql", import.meta.url), "utf8");
  await db.exec(migration); await db.exec(migration);
  const as = (role) => ({
    run: async (text, p) => db.transaction(async (tx) => { await tx.exec(`SET LOCAL ROLE ${role}`); return (await tx.query(text, p)).rows; }),
    tx: async (queries) => db.transaction(async (tx) => {
      await tx.exec(`SET LOCAL ROLE ${role}`);
      const out = [];
      for (const q of queries) out.push((await tx.query(q.text, q.params ?? [])).rows);
      return out;
    }),
  });
  const writer = as("axiomos_autopilot_qa_offer_writer"), reader = as("axiomos_offers_qa_reader");
  const v = validateInventoryInput({ kind: "vehiculo", make: "Toyota", model: "Tacoma", year: "2016", price: "18995", downPayment: "2000", financing: "si" }).value;
  const { id } = await createInventoryItem(writer, "prieto", v, "user:test");
  await createInventoryItem(writer, "otro-dealer", { ...v, model: "Civic" }, "user:test");
  const mine = await loadInventory(reader, "prieto");
  assert.deepEqual(mine.items.map((i) => i.model), ["Tacoma"]); // no ve el inventario de otro cliente
  await updateInventoryItem(writer, "prieto", id, { ...v, price: 1799500 }, "user:test");
  assert.equal((await loadInventory(reader, "prieto")).items[0].price_cents, 1799500);
  await setInventoryStatus(writer, "prieto", id, "vendido", "user:test");
  assert.equal((await loadInventory(reader, "prieto")).items.length, 0);
  assert.equal((await loadInventory(reader, "prieto", { includeSold: true })).items[0].status, "vendido");
  await assert.rejects(() => writer.run("DELETE FROM axiomos_commercial.inventory_items", []));
  await assert.rejects(() => updateInventoryItem(writer, "otro-dealer", id, v, "user:test"), /No se encontró/);
});
