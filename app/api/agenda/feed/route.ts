import { NextRequest } from "next/server";
import { neon } from "@neondatabase/serverless";
import { timingSafeEqual } from "node:crypto";
import { agendaFeedKey } from "../../../lib/crm/agenda-feed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Calendario privado de citas (.ics) para suscribirse desde Google Calendar, Apple o Outlook.
// La dirección lleva una clave derivada del PIN del CRM; si cambian el PIN, la dirección vieja deja de funcionar.
const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const esc = (s: string) => s.replace(/([,;\\])/g, "\\$1").replace(/\r?\n/g, "\\n");

export async function GET(req: NextRequest) {
  const pin = process.env.AXIOMOS_CRM_ACCESS_PIN;
  const key = req.nextUrl.searchParams.get("k") || "";
  const expected = pin ? agendaFeedKey(pin) : "";
  if (!pin || key.length !== expected.length || !timingSafeEqual(Buffer.from(key), Buffer.from(expected))) {
    return new Response("No autorizado", { status: 401 });
  }
  if (!process.env.DATABASE_URL) return new Response("Sin conexión", { status: 503 });
  const sql = neon(process.env.DATABASE_URL);
  const rows = await sql`
    SELECT id, starts_at, ends_at, contact_name, contact_phone, contact_email, company, reason, channel, status, notes, created_by
    FROM crm_appointments WHERE starts_at > NOW() - INTERVAL '30 days' AND status IN ('agendada','confirmada') ORDER BY starts_at LIMIT 500`;
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AxiomAI//CRM Agenda//ES", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "X-WR-CALNAME:Citas AxiomAI (CRM)", "X-WR-TIMEZONE:America/Puerto_Rico", "REFRESH-INTERVAL;VALUE=DURATION:PT15M", "X-PUBLISHED-TTL:PT15M"];
  for (const r of rows) {
    const desc = `Cliente: ${r.contact_name}\nTeléfono: ${r.contact_phone || "—"}\nCorreo: ${r.contact_email || "—"}\nCanal: ${r.channel}\nAgendada por: ${r.created_by === "axira" ? "Axira" : "el equipo"}${r.notes ? `\nNotas: ${r.notes}` : ""}`;
    lines.push("BEGIN:VEVENT", `UID:cita-${r.id}@axiomaisolutions.org`, `DTSTAMP:${f(new Date())}`,
      `DTSTART:${f(new Date(r.starts_at))}`, `DTEND:${f(new Date(r.ends_at))}`,
      `SUMMARY:${esc(`${r.status === "confirmada" ? "✔ " : ""}${r.reason || "Demo"} · ${r.contact_name}${r.company ? ` (${r.company})` : ""}`)}`,
      `DESCRIPTION:${esc(desc)}`,
      "BEGIN:VALARM", "TRIGGER:-PT60M", "ACTION:DISPLAY", "DESCRIPTION:Cita en 1 hora", "END:VALARM",
      "BEGIN:VALARM", "TRIGGER:-PT15M", "ACTION:DISPLAY", "DESCRIPTION:Cita en 15 minutos", "END:VALARM",
      "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return new Response(lines.join("\r\n"), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-store" } });
}
