// Llamadas reales de la línea del Autopilot (Telnyx → Conversation Insights).
// Solo acepta conversaciones de la línea del Autopilot; todo lo demás se ignora.
// Nunca toca call_leads ni las tablas del CRM actual.
import { inTenant } from "./axira-catalog-store.js";

export const AUTOPILOT_TENANT = "axiomai";
/** Línea de Telnyx dedicada al Autopilot (asistente "Axira - Autopilot"). */
export const AUTOPILOT_LINE = "+17874548757";

const digits = (v) => (typeof v === "string" ? v.replace(/\D/g, "") : "");
const sameLine = (v) => digits(v).length >= 10 && digits(v).slice(-10) === AUTOPILOT_LINE.slice(-10);
const text = (v, max) => {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s ? s.slice(0, max) : null;
};
const unknown = (v) => !v || /not provided|not specified|unknown|cannot be determined|no determinado/i.test(v);

/** Reglas de la línea: limpia lo que Telnyx devuelve en el orden del grupo de insights. */
export function parseInsight(webhook) {
  if (webhook?.event_type !== "conversation_insight_result") return { ok: false, reason: "event" };
  const payload = webhook?.payload ?? {};
  const meta = payload.metadata ?? {};
  const conversationId = text(payload.conversation_id ?? meta.conversation_id, 100);
  if (!conversationId || conversationId.length < 8) return { ok: false, reason: "conversation" };

  const agent = meta.telnyx_agent_target, from = meta.from, to = meta.to;
  // Solo la línea del Autopilot. Si la llamada no es de esa línea, no se guarda.
  if (![agent, from, to].some(sameLine)) return { ok: false, reason: "line" };
  const outbound = sameLine(from) && !sameLine(to);
  const caller = text(meta.telnyx_end_user_target, 40) ?? text(outbound ? to : from, 40);

  const r = Array.isArray(payload.results) ? payload.results.map((x) => x?.result) : [];
  const name = text(r[6], 120), company = text(r[5], 160);
  return {
    ok: true,
    record: {
      conversation_id: conversationId,
      line_phone: AUTOPILOT_LINE,
      caller_phone: caller,
      direction: outbound ? "outbound" : "inbound",
      next_action: text(r[0], 400),
      call_summary: text(r[1], 2000),
      call_outcome: text(r[2], 40),
      call_classification: text(r[3], 40),
      call_reason: unknown(r[4]) ? null : text(r[4], 600),
      caller_company: unknown(company) ? null : company,
      caller_name: unknown(name) ? null : name,
    },
  };
}

const COLUMNS = ["conversation_id", "line_phone", "caller_phone", "direction", "next_action", "call_summary",
  "call_outcome", "call_classification", "call_reason", "caller_company", "caller_name"];

/** Guarda la llamada (una sola vez por conversación). */
export async function saveCall(db, record, tenant = AUTOPILOT_TENANT) {
  const params = [tenant, ...COLUMNS.map((c) => record[c] ?? null)];
  const [rows] = await inTenant(db, tenant, [{
    text: `INSERT INTO axiomos_commercial.call_records (tenant_id, ${COLUMNS.join(", ")})
      VALUES (${params.map((_, i) => `$${i + 1}`).join(", ")})
      ON CONFLICT (tenant_id, conversation_id) DO NOTHING RETURNING id::text`,
    params,
  }]);
  return rows.length ? "saved" : "duplicate";
}

/** Últimas llamadas para el panel. */
export async function recentCalls(db, limit = 20, tenant = AUTOPILOT_TENANT) {
  const [rows] = await inTenant(db, tenant, [{
    text: `SELECT id::text, caller_phone, direction, caller_name, caller_company, call_reason, call_classification,
      call_outcome, next_action, call_summary, TO_CHAR(received_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS received_at
      FROM axiomos_commercial.call_records WHERE tenant_id = $1 ORDER BY received_at DESC LIMIT $2`,
    params: [tenant, Math.min(Math.max(1, limit), 50)],
  }]);
  return rows;
}

/** Diagnóstico sin datos personales: resultado de cada entrega del webhook. Nunca falla la petición. */
export async function logDelivery(db, outcome, signed, eventType, tenant = AUTOPILOT_TENANT) {
  if (!db) return;
  try {
    await inTenant(db, tenant, [{
      text: "INSERT INTO axiomos_commercial.call_webhook_log (tenant_id, outcome, signed, event_type) VALUES ($1, $2, $3, $4)",
      params: [tenant, String(outcome).slice(0, 30), Boolean(signed), typeof eventType === "string" ? eventType.slice(0, 60) : null],
    }]);
  } catch { /* el diagnóstico nunca bloquea */ }
}
