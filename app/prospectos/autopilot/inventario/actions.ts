"use server";

import { redirect } from "next/navigation";
import { validateInventoryInput } from "../../../lib/axira-inventory.mjs";
import { neonCatalogDb } from "../../../lib/axira-catalog-store.js";
import { addToCatalog, createInventoryItem, INVENTORY_TENANT, setInventoryStatus, updateInventoryItem } from "../../../lib/axira-inventory-store.js";
import { commercialIdentityAuth } from "../../../lib/commercial-identity-auth";
import { commercialIdentityDatabase, commercialMember, commercialOfferWriterDatabase } from "../../../lib/commercial-identity";

const PATH = "/prospectos/autopilot/inventario";
type Feedback = { ok?: string; error?: string; editar?: string };
function back(feedback: Feedback, hash = ""): never {
  const params = new URLSearchParams(Object.entries(feedback).filter(([, v]) => v) as [string, string][]);
  redirect(`${PATH}?${params}${hash}`);
}
const isRedirect = (error: unknown) => (error as { digest?: string })?.digest?.startsWith("NEXT_REDIRECT");

// Solo el propietario cambia el inventario. Escribe con el rol comercial restringido (sin borrar).
async function requireOwner() {
  const auth = commercialIdentityAuth();
  const reader = commercialIdentityDatabase();
  if (!auth || !reader) back({ error: "El acceso comercial no está disponible." });
  const { data, error } = await auth.getSession();
  if (error || !data?.user) redirect("/prospectos/autopilot/acceso");
  let membership;
  try { membership = await commercialMember(reader, data.user.id); }
  catch { back({ error: "No se pudo verificar tu permiso." }); }
  if (membership?.role !== "owner") back({ error: "Solo el propietario puede cambiar el inventario." });
  const writer = neonCatalogDb(commercialOfferWriterDatabase());
  if (!writer) back({ error: "La escritura no está habilitada en este entorno." });
  return { writer, actor: `user:${data.user.id}` };
}

export async function saveInventoryItem(formData: FormData) {
  const { writer, actor } = await requireOwner();
  const id = String(formData.get("id") ?? "").trim();
  const field = (name: string) => String(formData.get(name) ?? "");
  const names = ["kind", "vin", "make", "model", "edition", "year", "category", "bodyType", "cabType", "doors", "seats", "engine",
    "cylinders", "displacementL", "horsepower", "fuel", "drivetrain", "transmission", "mileage", "color", "interiorColor",
    "condition", "titleStatus", "owners", "accidentHistory", "warranty", "marbete", "price", "downPayment", "monthlyPayment",
    "paymentTermMonths", "financing", "features", "description", "photoUrl", "cost", "stockNumber", "arrivedOn", "status"];
  const result = validateInventoryInput(Object.fromEntries(names.map((n) => [n, field(n)])));
  if (!result.ok || !result.value) back({ error: result.error || "Revisa los datos.", editar: id || undefined }, "#formulario");
  const value = result.value;
  const name = [value.make, value.model, value.edition, value.year].filter(Boolean).join(" ");
  // La identificación también alimenta el catálogo de referencia (año, marca, modelo, edición). Si falla, no importa.
  if (value.kind === "vehiculo") await addToCatalog(writer, value, value.vin ? "vin" : "inventario").catch((error: { code?: string }) =>
    console.error("VEHICLE_CATALOG_WRITE_FAILED", error?.code ?? "unknown"));
  try {
    if (id) {
      await updateInventoryItem(writer, INVENTORY_TENANT, id, value, actor);
      back({ ok: `Cambios guardados: ${name}. Axira ya usa los datos nuevos.` });
    }
    await createInventoryItem(writer, INVENTORY_TENANT, value, actor);
    back({ ok: `Añadido al inventario: ${name}. Axira ya lo puede ofrecer.` });
  } catch (error) {
    if (isRedirect(error)) throw error;
    console.error("INVENTORY_SAVE_FAILED", (error as { code?: string })?.code ?? "unknown");
    back({ error: "No se pudo guardar. Intenta otra vez.", editar: id || undefined }, "#formulario");
  }
}

export async function changeInventoryStatus(formData: FormData) {
  const { writer, actor } = await requireOwner();
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  const label: Record<string, string> = { disponible: "disponible", apartado: "apartado", vendido: "vendido" };
  if (!label[status]) back({ error: "Estado inválido." });
  try {
    await setInventoryStatus(writer, INVENTORY_TENANT, id, status, actor);
    back({ ok: status === "vendido" ? "Marcado como vendido: Axira ya no lo ofrece." : `Marcado como ${label[status]}.` });
  } catch (error) {
    if (isRedirect(error)) throw error;
    console.error("INVENTORY_STATUS_FAILED", (error as { code?: string })?.code ?? "unknown");
    back({ error: "No se pudo cambiar el estado." });
  }
}
