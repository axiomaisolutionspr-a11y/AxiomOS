"use server";
import { cookies } from "next/headers";
import { createHash, timingSafeEqual } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { revalidatePath } from "next/cache";
import { addSiteDevice, addSiteZone, createSite, ingestRealEvent, setSiteAlarmMode, StoreError, transitionIncident } from "../../lib/security/store.mjs";

type Result = { ok: boolean; error?: string; message?: string };

async function db() {
  const pin = process.env.AXIOMOS_CRM_ACCESS_PIN;
  const cookie = (await cookies()).get("axiomos_crm_session")?.value;
  if (!pin || !cookie) return null;
  const expected = createHash("sha256").update(`axiomos-crm:${pin}`).digest("hex");
  if (cookie.length !== expected.length || !timingSafeEqual(Buffer.from(cookie), Buffer.from(expected))) return null;
  if (!process.env.DATABASE_URL) return null;
  const sql = neon(process.env.DATABASE_URL);
  return async (text: string, params: unknown[] = []) => (await sql.query(text, params)) as Record<string, unknown>[];
}

async function run(fn: (q: NonNullable<Awaited<ReturnType<typeof db>>>) => Promise<string | void>): Promise<Result> {
  const q = await db();
  if (!q) return { ok: false, error: "Tu sesión venció. Vuelve a ingresar al CRM." };
  try { const message = await fn(q); revalidatePath("/prospectos/seguridad"); return { ok: true, message: message || undefined }; }
  catch (e) { return { ok: false, error: e instanceof StoreError ? e.message : "No se pudo guardar. Intenta otra vez." }; }
}

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function crearSitio(f: FormData) {
  return run(async q => { await createSite(q, { name: text(f, "name"), address: text(f, "address"), alertPhones: text(f, "phones").split(/[,;\n]/).map(s => s.trim()).filter(Boolean) }); return "Cliente creado."; });
}
export async function agregarZona(f: FormData) {
  return run(async q => { await addSiteZone(q, text(f, "siteId"), { name: text(f, "name"), restricted: f.get("restricted") === "on" }); return "Zona agregada."; });
}
export async function agregarEquipo(f: FormData) {
  return run(async q => { const id = await addSiteDevice(q, text(f, "siteId"), { name: text(f, "name"), zoneId: text(f, "zoneId"), kind: text(f, "kind"), sensorType: text(f, "sensorType") || null, vendor: text(f, "vendor") || null }); return `Equipo registrado. Su ID para el puente es ${id}`; });
}
export async function cambiarModo(siteId: string, mode: string) {
  return run(async q => { await setSiteAlarmMode(q, siteId, mode); return "Modo de alarma actualizado."; });
}
export async function cambiarIncidente(id: string, to: string, reason: string) {
  return run(async q => { await transitionIncident(q, id, to, { by: "CRM", reason }); return "Incidente actualizado."; });
}
/** Prueba sin cámara: crea el mismo evento que mandaría el puente. Si las alertas están activas, manda el SMS real. */
export async function probarEvento(siteId: string, deviceId: string, type: string) {
  return run(async q => { const r = await ingestRealEvent(q, { siteId, deviceId, type, source: "vendor", raw: { prueba: true } }); return `Prueba: ${r.action}${r.incident ? ` · ${r.incident.priority} ${r.incident.title}` : ""}${r.alerts.length ? ` · SMS: ${r.alerts.map(a => a.status).join(", ")}` : ""}`; });
}
