import { NextRequest, NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { dailySummary, prHour, reminderEmail } from "../../../lib/axira-daily.mjs";
import { noFollowupMap } from "../../../lib/axira-command-ai.mjs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TENANT = process.env.AXIOMOS_TENANT_ID || "axiomai";
const SUMMARY_HOUR = Number(process.env.AXIRA_RESUMEN_HORA ?? 7); // hora de Puerto Rico

// Cada hora (vercel.json): manda por correo al dueño los recordatorios que vencieron en la última hora,
// y a las 7:00 a. m. de Puerto Rico el resumen del día. Solo envía en producción y con EMAIL_ENABLED=true.
// Le escribe solo al correo del dueño (EMAIL_ALERT_TO), nunca a clientes.
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && request.headers.get("authorization") !== `Bearer ${cronSecret}`) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!process.env.DATABASE_URL) return NextResponse.json({ status: "sin_base" }, { status: 500 });
  const sql = neon(process.env.DATABASE_URL);
  const live = process.env.VERCEL_ENV === "production" && String(process.env.EMAIL_ENABLED).toLowerCase() === "true";
  const force = request.nextUrl.searchParams.get("resumen") === "1" && Boolean(cronSecret);
  const out: Record<string, unknown> = { live };

  try {
    // Recordatorios con hora que vencieron en la última hora.
    let due: { id: string; text: string }[] = [];
    try {
      due = (await sql`SELECT id::text, text FROM axira_asiste.owner_memory WHERE tenant_id = ${TENANT} AND status = 'activa'
        AND remind_at IS NOT NULL AND remind_at <= now() AND remind_at > now() - interval '65 minutes'`) as { id: string; text: string }[];
    } catch { due = []; }
    if (due.length) { const m = reminderEmail(due); out.reminders = due.length; if (live) out.reminderSent = await send(m); }

    if (prHour() === SUMMARY_HOUR || force) {
      const [appointments, followups, waiting, memory] = await Promise.all([
        sql`SELECT starts_at, contact_name, reason, status FROM crm_appointments WHERE status IN ('agendada','confirmada')
          AND (starts_at AT TIME ZONE 'America/Puerto_Rico')::date = (now() AT TIME ZONE 'America/Puerto_Rico')::date ORDER BY starts_at`,
        sql`SELECT id::text AS id, COALESCE(NULLIF(caller_name,''), caller_phone, 'Contacto') AS name, follow_up_at, crm_stage AS stage,
            (follow_up_at < date_trunc('day', now() AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico') AS overdue
          FROM prospects WHERE follow_up_at IS NOT NULL AND COALESCE(crm_stage,'') NOT IN ('Vendido','Perdido','Cita agendada')
          AND (follow_up_at AT TIME ZONE 'America/Puerto_Rico')::date <= (now() AT TIME ZONE 'America/Puerto_Rico')::date ORDER BY follow_up_at LIMIT 30`,
        sql`SELECT DISTINCT ON (m.conversation_key) m.phone, m.message, m.created_at AS last_at, COALESCE(NULLIF(p.caller_name,''), m.phone) AS name, m.role
          FROM whatsapp_messages m LEFT JOIN prospects p ON right(regexp_replace(p.caller_phone,'\\D','','g'),10) = right(regexp_replace(m.phone,'\\D','','g'),10)
          WHERE m.created_at > now() - interval '3 days' ORDER BY m.conversation_key, m.created_at DESC`,
        sql`SELECT text FROM axira_asiste.owner_memory WHERE tenant_id = ${TENANT} AND status = 'activa' ORDER BY created_at DESC LIMIT 15`.catch(() => []),
      ]);
      // Sin los que el dueño marcó como prueba, error o spam.
      const noFollow = noFollowupMap(await sql`SELECT text FROM axira_asiste.owner_memory WHERE tenant_id = ${TENANT} AND status = 'activa' AND text LIKE '[clasificacion:%' ORDER BY created_at DESC LIMIT 500`.catch(() => []));
      const followupsKept = (followups as { id: string }[]).filter((f) => !noFollow.has(f.id));
      const dateLabel = new Date().toLocaleDateString("es-PR", { timeZone: "America/Puerto_Rico", weekday: "long", day: "numeric", month: "long" });
      const s = dailySummary({
        dateLabel, appointments: appointments as never, followups: followupsKept as never, memory: memory as never,
        waiting: (waiting as { role: string; name: string; phone: string; last_at: string; message: string }[]).filter((w) => w.role === "user").slice(0, 20),
      });
      out.summary = { total: s.total, subject: s.subject };
      if (live) out.summarySent = await send(s);
    }
    console.info("axira_resumen", out);
    return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("axira_resumen", { error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json({ status: "error" }, { status: 500 });
  }
}

async function send(m: { subject: string; text: string; html: string }) {
  const key = process.env.RESEND_API_KEY, from = process.env.EMAIL_ALERT_FROM, to = process.env.EMAIL_ALERT_TO;
  if (!key || !from || !to) return false;
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject: m.subject, text: m.text, html: m.html }) });
  if (!r.ok) console.error("axira_resumen_email", { status: r.status });
  return r.ok;
}
