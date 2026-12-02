import type { Metadata } from "next";
import { headers } from "next/headers";
import { neon } from "@neondatabase/serverless";
import AgendaBoard, { type Appointment, type Block } from "./AgendaBoard";
import { agendaFeedKey } from "../../lib/crm/agenda-feed";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Agenda de citas · AxiomAI CRM", robots: { index: false, follow: false } };

export default async function AgendaPage() {
  let items: Appointment[] = [];
  let blocks: Block[] = [];
  let error = "";
  if (!process.env.DATABASE_URL) error = "La agenda necesita la conexión del CRM.";
  else {
    const sql = neon(process.env.DATABASE_URL);
    try {
      const rows = await sql`
        SELECT id::text AS id, starts_at, ends_at, contact_name, contact_phone, contact_email, company, reason, channel, status, link_sent_at, created_by, notes
        FROM crm_appointments
        WHERE starts_at > NOW() - INTERVAL '120 days'
        ORDER BY starts_at ASC LIMIT 1500`;
      items = rows.map((r) => ({
        id: String(r.id), startsAt: new Date(r.starts_at).toISOString(), endsAt: new Date(r.ends_at).toISOString(),
        name: String(r.contact_name || ""), phone: String(r.contact_phone || ""), email: String(r.contact_email || ""),
        company: String(r.company || ""), reason: String(r.reason || ""), channel: String(r.channel || ""),
        status: String(r.status || "agendada"), linkSentAt: r.link_sent_at ? new Date(r.link_sent_at).toISOString() : null,
        createdBy: String(r.created_by || ""), notes: String(r.notes || ""),
      }));
    } catch (e) {
      error = String(e instanceof Error ? e.message : e).includes("crm_appointments")
        ? "La agenda todavía no está activada en esta base de datos."
        : "No se pudo cargar la agenda.";
    }
    try {
      const rows = await sql`SELECT id::text AS id, starts_at, ends_at, label FROM crm_agenda_blocks WHERE ends_at > NOW() - INTERVAL '30 days' ORDER BY starts_at LIMIT 300`;
      blocks = rows.map((r) => ({ id: String(r.id), startsAt: new Date(r.starts_at).toISOString(), endsAt: new Date(r.ends_at).toISOString(), label: String(r.label || "Ocupado") }));
    } catch { /* tabla de bloqueos aún no creada */ }
  }
  const pin = process.env.AXIOMOS_CRM_ACCESS_PIN;
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "axiomaisolutions.org";
  const feedUrl = pin ? `https://${host}/api/agenda/feed?k=${agendaFeedKey(pin)}` : "";
  return <AgendaBoard items={items} blocks={blocks} error={error} feedUrl={feedUrl} />;
}
