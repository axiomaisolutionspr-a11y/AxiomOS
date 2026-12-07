"use server";
// "Habla con tu CRM": aplica los pasos que la persona aprobó en la barra.
// Cada paso se valida aquí otra vez (sesión, ids, etapas, horario de la agenda). Nada le escribe al cliente.
import { cookies } from "next/headers";
import { createHash, timingSafeEqual } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { revalidatePath } from "next/cache";
import { STAGES } from "../../lib/crm/model";
import { bookSlot, localToUtc, rescheduleSlot } from "../../lib/crm/agenda.mjs";
import { historyLine } from "../../lib/crm/history.mjs";

export type CommandStep =
  | { type: "set_stage"; contactId: string; stage: string }
  | { type: "assign"; contactId: string; owner: string }
  | { type: "add_note"; contactId: string; text: string }
  | { type: "create_followup"; contactId: string; fecha: string; hora: string; task: string }
  | { type: "move_appointment"; appointmentId: string; fecha: string; hora: string }
  | { type: "cancel_appointment"; appointmentId: string }
  | { type: "confirm_appointment"; appointmentId: string }
  | { type: "create_appointment"; contactId: string; fecha: string; hora: string; reason: string };

export type StepResult = { ok: boolean; message: string };

async function authorized() {
  const pin = process.env.AXIOMOS_CRM_ACCESS_PIN;
  const cookie = (await cookies()).get("axiomos_crm_session")?.value;
  if (!pin || !cookie) return false;
  const expected = createHash("sha256").update(`axiomos-crm:${pin}`).digest("hex");
  return cookie.length === expected.length && timingSafeEqual(Buffer.from(cookie), Buffer.from(expected));
}

const isId = (v: unknown) => typeof v === "string" && /^\d{1,18}$/.test(v);
const isDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isTime = (v: unknown) => typeof v === "string" && /^\d{2}:\d{2}$/.test(v);
const clip = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);

export async function runCommandSteps(steps: CommandStep[]): Promise<{ ok: boolean; error?: string; results: StepResult[] }> {
  if (!(await authorized())) return { ok: false, error: "Tu sesión venció. Vuelve a ingresar al CRM.", results: [] };
  if (!Array.isArray(steps) || steps.length === 0 || steps.length > 25) return { ok: false, error: "No hay pasos válidos para aplicar.", results: [] };
  if (!process.env.DATABASE_URL) return { ok: false, error: "No se pudo conectar con el CRM.", results: [] };
  const sql = neon(process.env.DATABASE_URL);
  const results: StepResult[] = [];
  let touchedAgenda = false;

  for (const step of steps) {
    try {
      switch (step?.type) {
        case "set_stage": {
          if (!isId(step.contactId) || !STAGES.some((s) => s === step.stage)) { results.push({ ok: false, message: "Etapa o contacto no válido." }); break; }
          const r = await sql`UPDATE prospects SET crm_stage=${step.stage}, crm_notes=CONCAT_WS(E'\n\n', crm_notes, ${historyLine(`Etapa cambiada a ${step.stage}.`, new Date(), "Axira")}::text), updated_at=NOW() WHERE id=${step.contactId} RETURNING id`;
          results.push(r.length ? { ok: true, message: `Etapa cambiada a ${step.stage}.` } : { ok: false, message: "No se encontró el contacto." });
          break;
        }
        case "assign": {
          const owner = clip(step.owner, 180);
          if (!isId(step.contactId) || !owner) { results.push({ ok: false, message: "Falta a quién asignarlo." }); break; }
          const r = await sql`UPDATE prospects SET assigned_to=${owner}, crm_notes=CONCAT_WS(E'\n\n', crm_notes, ${historyLine(`Asignado a ${owner}.`, new Date(), "Axira")}::text), updated_at=NOW() WHERE id=${step.contactId} RETURNING id`;
          results.push(r.length ? { ok: true, message: `Asignado a ${owner}.` } : { ok: false, message: "No se encontró el contacto." });
          break;
        }
        case "add_note": {
          const text = clip(step.text, 1000);
          if (!isId(step.contactId) || !text) { results.push({ ok: false, message: "La nota está vacía." }); break; }
          const r = await sql`UPDATE prospects SET crm_notes=CONCAT_WS(E'\n\n', crm_notes, ${`Nota del equipo: ${text}`}::text), updated_at=NOW() WHERE id=${step.contactId} RETURNING id`;
          results.push(r.length ? { ok: true, message: "Nota guardada." } : { ok: false, message: "No se encontró el contacto." });
          break;
        }
        case "create_followup": {
          const at = isDate(step.fecha) && isTime(step.hora) ? localToUtc(step.fecha, step.hora) : null;
          const task = clip(step.task, 300);
          if (!isId(step.contactId) || !at || at.getTime() < Date.now() - 3600_000 || at.getTime() > Date.now() + 366 * 86_400_000) { results.push({ ok: false, message: "La fecha del recordatorio no es válida." }); break; }
          const r = await sql`UPDATE prospects SET follow_up_at=${at.toISOString()},
            crm_notes=CONCAT_WS(E'\n\n', crm_notes, ${historyLine(`Seguimiento programado para ${new Intl.DateTimeFormat("es-PR", { timeZone: "America/Puerto_Rico", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(at)}${task ? `: ${task}` : "."}`, new Date(), "Axira")}::text),
            updated_at=NOW() WHERE id=${step.contactId} RETURNING id`;
          results.push(r.length ? { ok: true, message: "Recordatorio guardado." } : { ok: false, message: "No se encontró el contacto." });
          break;
        }
        case "move_appointment": {
          if (!isId(step.appointmentId) || !isDate(step.fecha) || !isTime(step.hora)) { results.push({ ok: false, message: "Cita no válida." }); break; }
          const r = await rescheduleSlot(sql, step.appointmentId, step.fecha, step.hora);
          touchedAgenda = true;
          results.push(r.ok ? { ok: true, message: `Cita movida a ${r.texto}.` }
            : { ok: false, message: `No se pudo mover: ${r.error}.${r.alternativas?.length ? ` Libres: ${r.alternativas.map((a: { texto: string }) => a.texto).join("; ")}.` : ""}` });
          break;
        }
        case "cancel_appointment":
        case "confirm_appointment": {
          if (!isId(step.appointmentId)) { results.push({ ok: false, message: "Cita no válida." }); break; }
          const status = step.type === "cancel_appointment" ? "cancelada" : "confirmada";
          const r = await sql`UPDATE crm_appointments SET status=${status}, updated_at=NOW() WHERE id=${step.appointmentId} AND status IN ('agendada','confirmada') RETURNING id`;
          touchedAgenda = true;
          results.push(r.length ? { ok: true, message: status === "cancelada" ? "Cita cancelada." : "Cita marcada como confirmada." } : { ok: false, message: "Esa cita ya no está activa." });
          break;
        }
        case "create_appointment": {
          if (!isId(step.contactId) || !isDate(step.fecha) || !isTime(step.hora)) { results.push({ ok: false, message: "Cita no válida." }); break; }
          const rows = await sql`SELECT caller_name, caller_phone, caller_company FROM prospects WHERE id=${step.contactId} LIMIT 1` as Array<{ caller_name: string | null; caller_phone: string | null; caller_company: string | null }>;
          const c = rows[0];
          if (!c) { results.push({ ok: false, message: "No se encontró el contacto." }); break; }
          const r = await bookSlot(sql, { fecha: step.fecha, hora: step.hora, nombre: c.caller_name || "Cliente", telefono: c.caller_phone || "", empresa: c.caller_company || "", motivo: clip(step.reason, 120) || "Cita", canal: "equipo" });
          touchedAgenda = true;
          if (r.ok) {
            await sql`UPDATE crm_appointments SET created_by='equipo' WHERE id=${r.id}`;
            await sql`UPDATE prospects SET crm_notes=CONCAT_WS(E'\n\n', crm_notes, ${historyLine(`Cita agendada: ${r.texto}.`, new Date(), "Axira")}::text), updated_at=NOW() WHERE id=${step.contactId}`;
          }
          results.push(r.ok ? { ok: true, message: `Cita agendada: ${r.texto}.` }
            : { ok: false, message: `No se pudo agendar: ${r.error}.${r.alternativas?.length ? ` Libres: ${r.alternativas.map((a: { texto: string }) => a.texto).join("; ")}.` : ""}` });
          break;
        }
        default:
          results.push({ ok: false, message: "Ese paso todavía no se puede hacer desde la barra." });
      }
    } catch (error) {
      console.error("CRM_COMMAND_STEP_FAILED", { type: step?.type, error: error instanceof Error ? error.message : String(error) });
      results.push({ ok: false, message: "No se pudo guardar este paso. Lo demás sigue igual." });
    }
  }
  console.info("CRM_COMMAND_APPLIED", { steps: steps.length, ok: results.filter((r) => r.ok).length });
  revalidatePath("/prospectos/simple");
  if (touchedAgenda) revalidatePath("/prospectos/agenda");
  return { ok: results.some((r) => r.ok), results };
}
