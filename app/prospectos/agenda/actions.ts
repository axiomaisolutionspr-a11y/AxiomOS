"use server";
import { cookies } from "next/headers";
import { createHash, timingSafeEqual } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { revalidatePath } from "next/cache";
import { bookSlot } from "../../lib/crm/agenda.mjs";

async function authorized() {
  const pin = process.env.AXIOMOS_CRM_ACCESS_PIN;
  const cookie = (await cookies()).get("axiomos_crm_session")?.value;
  if (!pin || !cookie) return false;
  const expected = createHash("sha256").update(`axiomos-crm:${pin}`).digest("hex");
  return cookie.length === expected.length && timingSafeEqual(Buffer.from(cookie), Buffer.from(expected));
}

const STATUSES = ["agendada", "confirmada", "completada", "cancelada", "no_asistio"];

export async function setAppointmentStatus(id: string, status: string): Promise<{ ok: boolean; error?: string }> {
  if (!(await authorized())) return { ok: false, error: "Tu sesión venció. Vuelve a ingresar al CRM." };
  if (!/^\d+$/.test(id) || !STATUSES.includes(status)) return { ok: false, error: "Cita no válida." };
  if (!process.env.DATABASE_URL) return { ok: false, error: "No se pudo conectar con el CRM." };
  try {
    const sql = neon(process.env.DATABASE_URL);
    await sql`UPDATE crm_appointments SET status=${status}, updated_at=NOW() WHERE id=${id}`;
    revalidatePath("/prospectos/agenda");
    return { ok: true };
  } catch {
    return { ok: false, error: "No se pudo actualizar la cita." };
  }
}

export async function markLinkSent(id: string): Promise<{ ok: boolean; error?: string }> {
  if (!(await authorized())) return { ok: false, error: "Tu sesión venció. Vuelve a ingresar al CRM." };
  if (!/^\d+$/.test(id) || !process.env.DATABASE_URL) return { ok: false, error: "Cita no válida." };
  try {
    const sql = neon(process.env.DATABASE_URL);
    await sql`UPDATE crm_appointments SET link_sent_at=NOW(), updated_at=NOW() WHERE id=${id}`;
    revalidatePath("/prospectos/agenda");
    return { ok: true };
  } catch {
    return { ok: false, error: "No se pudo guardar." };
  }
}

/** El equipo agenda una cita a mano (por ejemplo, una llamada). Usa las mismas reglas que Axira. */
export async function addAppointment(data: FormData): Promise<{ ok: boolean; error?: string }> {
  if (!(await authorized())) return { ok: false, error: "Tu sesión venció. Vuelve a ingresar al CRM." };
  if (!process.env.DATABASE_URL) return { ok: false, error: "No se pudo conectar con el CRM." };
  try {
    const sql = neon(process.env.DATABASE_URL);
    const res = await bookSlot(sql, {
      fecha: String(data.get("fecha") || ""), hora: String(data.get("hora") || ""),
      nombre: String(data.get("nombre") || ""), telefono: String(data.get("telefono") || ""),
      correo: String(data.get("correo") || ""), empresa: String(data.get("empresa") || ""),
      motivo: String(data.get("motivo") || "Demo"), canal: "equipo",
    });
    if (!res.ok) return { ok: false, error: `No se pudo agendar: ${res.error}.` + (res.alternativas?.length ? ` Libres: ${res.alternativas.map((a: { texto: string }) => a.texto).join("; ")}.` : "") };
    await sql`UPDATE crm_appointments SET created_by='equipo' WHERE id=${res.id}`;
    revalidatePath("/prospectos/agenda");
    return { ok: true };
  } catch {
    return { ok: false, error: "No se pudo agendar la cita." };
  }
}
