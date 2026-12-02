import type { Metadata } from "next";
import { neon } from "@neondatabase/serverless";
import AgendaBoard, { type Appointment } from "./AgendaBoard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Agenda de citas · AxiomAI CRM", robots: { index: false, follow: false } };

export default async function AgendaPage() {
  let items: Appointment[] = [];
  let error = "";
  if (!process.env.DATABASE_URL) error = "La agenda necesita la conexión del CRM.";
  else {
    try {
      const sql = neon(process.env.DATABASE_URL);
      const rows = await sql`
        SELECT id::text AS id, starts_at, ends_at, contact_name, contact_phone, contact_email, company, reason, channel, status, link_sent_at, created_by, created_at
        FROM crm_appointments
        WHERE starts_at > NOW() - INTERVAL '7 days'
        ORDER BY starts_at ASC LIMIT 300`;
      items = rows.map((r) => ({
        id: String(r.id), startsAt: new Date(r.starts_at).toISOString(), endsAt: new Date(r.ends_at).toISOString(),
        name: String(r.contact_name || ""), phone: String(r.contact_phone || ""), email: String(r.contact_email || ""),
        company: String(r.company || ""), reason: String(r.reason || ""), channel: String(r.channel || ""),
        status: String(r.status || "agendada"), linkSentAt: r.link_sent_at ? new Date(r.link_sent_at).toISOString() : null,
        createdBy: String(r.created_by || ""),
      }));
    } catch (e) {
      error = String(e instanceof Error ? e.message : e).includes("crm_appointments")
        ? "La agenda todavía no está activada en esta base de datos."
        : "No se pudo cargar la agenda.";
    }
  }
  return <AgendaBoard items={items} error={error} />;
}
