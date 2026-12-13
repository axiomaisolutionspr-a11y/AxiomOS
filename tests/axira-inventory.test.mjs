import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  answerFromInventory, decodeVinOffline, describeItem, inventoryContext, vinCheckDigitOk, mapVpicResult, matchInventory, parseInventoryQuestion, validateInventoryInput, money,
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

const SPECS = [
  { id: "10", kind: "vehiculo", make: "Toyota", model: "Tacoma", edition: "SR5", year: 2016, category: "pickup", body_type: "pickup",
    cab_type: "doble", doors: 4, engine: "3.5L V6", drivetrain: "4x4", fuel: "gasolina", transmission: "automatica", mileage: 98000,
    color: "Gris", price_cents: 2299500, down_payment_cents: 250000, financing: true, cost_cents: 1700000, status: "disponible", description: "" },
  { id: "11", kind: "vehiculo", make: "Honda", model: "Civic", edition: "LX", year: 2018, category: "carro", body_type: "sedan", doors: 4,
    engine: "2.0L 4 cil.", drivetrain: "fwd", transmission: "cvt", mileage: 61000, price_cents: 1549500, title_status: "reconstruido",
    status: "disponible", description: "" },
  { id: "12", kind: "vehiculo", make: "Toyota", model: "RAV4", edition: "XLE", year: 2020, category: "guagua", body_type: "suv", doors: 4,
    engine: "2.5L 4 cil.", drivetrain: "awd", fuel: "hibrido", price_cents: 2650000, status: "disponible", description: "" },
];

test("identificación completa: edición, cabina, motor y tracción en la respuesta", () => {
  const reply = answerFromInventory(SPECS, "¿Tienes una Tacoma 4x4?");
  assert.match(reply, /Toyota Tacoma SR5 2016 \(doble cabina \(crew\), 4 puertas, 3\.5L V6, 4x4\)/);
  assert.match(answerFromInventory(SPECS, "busco una pickup doble cabina"), /Tacoma SR5/);
  assert.match(answerFromInventory(SPECS, "tienen algo híbrido?"), /RAV4 XLE 2020[\s\S]*híbrido/);
  assert.match(answerFromInventory(SPECS, "tienen guaguas AWD?"), /RAV4/);
  assert.match(answerFromInventory(SPECS, "¿tienen algún carro del 2019 en adelante?"), /RAV4/);
  assert.match(answerFromInventory(SPECS, "tienes un Civic 4x4?"), /no tenemos Honda Civic 4x4 disponible/);
});

test("el título reconstruido se dice y el costo nunca sale", () => {
  assert.match(describeItem(SPECS[1]), /título reconstruido/);
  const all = [answerFromInventory(SPECS, "que inventario tienen"), inventoryContext(SPECS, "tacoma")].join("\n");
  assert.doesNotMatch(all, /17,000/); // costo privado
});

test("VIN decodificado por NHTSA se convierte a los campos del formulario", () => {
  const r = mapVpicResult({ ModelYear: "2016", Make: "TOYOTA", Model: "Tacoma", Trim: "SR5", BodyClass: "Pickup",
    BodyCabType: "Crew/Super Crew/Crew Max", Doors: "4", DisplacementL: "3.5", EngineCylinders: "6", EngineConfiguration: "V-Shaped",
    EngineHP: "278", FuelTypePrimary: "Gasoline", DriveType: "4WD/4-Wheel Drive/4x4", TransmissionStyle: "Automatic", ErrorCode: "0" });
  assert.equal(r.ok, true);
  assert.deepEqual({ ...r.fields }, { year: 2016, make: "Toyota", model: "Tacoma", edition: "SR5", bodyType: "pickup", category: "pickup",
    cabType: "doble", doors: 4, seats: null, engine: "3.5L V6", cylinders: 6, displacementL: 3.5, horsepower: 278, fuel: "gasolina",
    drivetrain: "4x4", transmission: "automatica" });
  assert.equal(r.warning, null);
  assert.equal(mapVpicResult({ Make: "BMW", ModelYear: "2019", Model: "X5", BodyClass: "Sport Utility Vehicle (SUV)/Multi-Purpose Vehicle (MPV)",
    ElectrificationLevel: "PHEV", DriveType: "AWD/All-Wheel Drive" }).fields.fuel, "hibrido_enchufable");
  assert.equal(mapVpicResult({ Make: "", ModelYear: "" }).ok, false);
});

test("VIN sin internet: año, marca y dígito verificador", () => {
  assert.equal(vinCheckDigitOk("1HGCM82633A004352"), true);
  assert.equal(vinCheckDigitOk("1HGCM82633A004353"), false);
  assert.deepEqual(decodeVinOffline("1HGCM82633A004352"), { year: 2003, make: "Honda" });
  assert.deepEqual(decodeVinOffline("5TFAZ5CN0GX012345", new Date("2026-12-13")), { year: 2016, make: "Toyota" });
  assert.equal(decodeVinOffline("123"), null);
});

test("validación de las especificaciones", () => {
  const ok = validateInventoryInput({ kind: "vehiculo", vin: "5tfaz5cn0gx 000000", make: "Toyota", model: "Tacoma", edition: "SR5",
    bodyType: "pickup", cabType: "doble", doors: "4", displacementL: "3.5", cylinders: "6", drivetrain: "4x4", cost: "17000" });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.vin, "5TFAZ5CN0GX000000");
  assert.equal(ok.value.category, "pickup"); // sale de la carrocería
  assert.equal(ok.value.cost, 1700000);
  assert.equal(validateInventoryInput({ kind: "vehiculo", make: "Toyota", model: "Tacoma", vin: "IOQ123" }).ok, false);
  assert.equal(validateInventoryInput({ kind: "vehiculo", make: "Toyota", model: "Tacoma", photoUrl: "http://x" }).ok, false);
});

// Base de datos real (PGlite) con un rol sin privilegios para que RLS aplique. Se salta si PGlite no está instalado.
test("base de datos: RLS por cliente, sin borrar y estados", async (t) => {
  let PGlite;
  try { ({ PGlite } = await import("@electric-sql/pglite")); } catch { t.skip("PGlite no está instalado aquí"); return; }
  const { createInventoryItem, loadInventory, setInventoryStatus, updateInventoryItem } = await import("../app/lib/axira-inventory-store.js");
  const db = await PGlite.create({ dataDir: await mkdtemp(join(tmpdir(), "axiomos-inv-")) });
  await db.exec("CREATE ROLE axiomos_autopilot_qa_offer_writer NOLOGIN; CREATE ROLE axiomos_offers_qa_reader NOLOGIN;");
  const migration = await readFile(new URL("../database/migrations/20261213_axiomos_inventory_qa.sql", import.meta.url), "utf8");
  const specs = await readFile(new URL("../database/migrations/20261213b_axiomos_inventory_specs_qa.sql", import.meta.url), "utf8");
  await db.exec(migration); await db.exec(specs); await db.exec(migration); await db.exec(specs);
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
