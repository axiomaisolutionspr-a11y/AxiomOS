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


// ── Limpieza de lo que escriben los insights (a veces devuelven oraciones largas, en inglés o español) ──
const unquote = (v) => v.replace(/^["'“”«»\s]+|["'“”«»\s.]+$/g, "").trim();
const sentence = (v) => v.length > 60 || /[.!?]\s|\b(however|sin embargo|but|pero)\b/i.test(v);

/** Nombre corto de quien llamó, o null si Telnyx no lo sabe. */
export function cleanCallerName(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const v = value.trim();
  const m = v.match(/(?:caller'?s (?:full )?name is|caller name is|full name is|first name is|name is|se llama|nombre (?:completo )?(?:del (?:usuario|llamante|cliente) )?es)\s*:?\s*["'“]?([A-Za-zÀ-ÿ'’ -]{2,60}?)["'”]?(?=[.,;\n]|$| y | and |\s\()/i);
  if (m?.[1]) return unquote(m[1]) || null;
  if (unknown(v)) return null;
  return sentence(v) ? null : unquote(v).slice(0, 120) || null;
}

/** Nombre corto del negocio, o null. Nunca devuelve AxiomAI (somos nosotros). */
export function cleanCompany(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const v = value.trim();
  if (/not provided|not specified|unknown|no (?:specific )?(?:company|business) name|no (?:se )?(?:proporcion|mencion)/i.test(v)) return null;
  const m = v.match(/(?:company or business name is|business name is|company name is|nombre de (?:la )?(?:empresa|compañía|negocio)(?: del usuario)? es)\s*:?\s*["'“]?([^"'”,.;\n]{2,80})/i);
  const out = m?.[1] ? unquote(m[1]) : (sentence(v) ? null : unquote(v));
  if (!out || /^axiom\s*ai(?: solutions)?$/i.test(out)) return null;
  return out.slice(0, 160);
}

const ACTIONS = [
  [/human follow[- ]?up|seguimiento humano/i, "Seguimiento por una persona"],
  [/call ?back|devolver la llamada/i, "Devolver la llamada"],
  [/schedule (?:an )?appointment|agendar (?:una )?cita/i, "Agendar cita"],
  [/send information|enviar información/i, "Enviar información"],
  [/transfer/i, "Transferir"],
  [/no (?:action|follow[- ]?up) (?:required|needed)?|ninguna acción/i, "No requiere acción"],
];
/** Próximo paso corto en español. */
export function cleanNextAction(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  for (const [re, label] of ACTIONS) if (re.test(value)) return label;
  return value.trim().slice(0, 400);
}

const OUTCOMES = { "information provided": "Información dada", "caller hung up": "Colgó", "message taken": "Mensaje tomado",
  transferred: "Transferida", "appointment scheduled": "Cita agendada", resolved: "Resuelta", other: "Otro" };
const CLASSES = { "new prospect": "Prospecto nuevo", "existing client": "Cliente actual", appointment: "Cita", support: "Soporte",
  sales: "Ventas", spam: "Spam", other: "Otro" };
export const outcomeLabel = (v) => (v ? OUTCOMES[v.trim().toLowerCase()] ?? v : null);
export const classificationLabel = (v) => (v ? CLASSES[v.trim().toLowerCase()] ?? v : null);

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
  const name = cleanCallerName(r[6]), company = cleanCompany(r[5]);
  return {
    ok: true,
    record: {
      conversation_id: conversationId,
      line_phone: AUTOPILOT_LINE,
      caller_phone: caller,
      direction: outbound ? "outbound" : "inbound",
      next_action: cleanNextAction(r[0]),
      call_summary: text(r[1], 2000),
      call_outcome: text(r[2], 40),
      call_classification: text(r[3], 40),
      call_reason: unknown(r[4]) ? null : text(r[4], 600),
      caller_company: company,
      caller_name: name,
    },
  };
}

const COLUMNS = ["conversation_id", "line_phone", "caller_phone", "direction", "next_action", "call_summary",
  "call_outcome", "call_classification", "call_reason", "caller_company", "caller_name"];

/** Guarda la llamada (una sola vez por conversación). */
export async function saveCall(db, record, tenant = AUTOPILOT_TENANT) {
  // Hora real de la llamada si Telnyx la da; si no, la hora en que se guarda.
  const at = typeof record.received_at === "string" && !Number.isNaN(Date.parse(record.received_at)) ? record.received_at : null;
  const params = [tenant, ...COLUMNS.map((c) => record[c] ?? null), at];
  const [rows] = await inTenant(db, tenant, [{
    text: `INSERT INTO axiomos_commercial.call_records (tenant_id, ${COLUMNS.join(", ")}, received_at)
      VALUES (${params.slice(0, -1).map((_, i) => `$${i + 1}`).join(", ")}, COALESCE($${params.length}::timestamptz, now()))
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
  // Limpia también las filas guardadas antes de estas reglas.
  return rows.map((r) => ({ ...r, caller_name: cleanCallerName(r.caller_name), caller_company: cleanCompany(r.caller_company),
    next_action: cleanNextAction(r.next_action), call_outcome: outcomeLabel(r.call_outcome),
    call_classification: classificationLabel(r.call_classification) }));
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

// ── Sincronización por la API de Telnyx (no depende de que llegue el webhook) ──
/** Asistente "Axira - Autopilot" (solo atiende la línea 787-454-8757). */
export const AUTOPILOT_ASSISTANT_ID = "assistant-6c906e0d-5fb2-484b-a79b-bfcc7bbe0fcd";
const TELNYX_API = "https://api.telnyx.com/v2";

/** Plantillas de insights de la cuenta (IDs fijos de Telnyx) → columna de call_records. */
export const INSIGHT_COLUMNS = {
  "1419ed0d-a624-4409-9e6f-609d5d2d9de3": "next_action",
  "8e094e1e-c618-48ec-9985-0ef0ec5dd2b1": "next_action", // "Name Action": mismas instrucciones
  "ccb54a39-eb06-4f71-9030-d4fc6718eef7": "call_summary",
  "40a274eb-0363-421d-9661-294fa482a7fe": "call_outcome",
  "702ee855-e015-4194-a641-6665d71cec00": "call_classification",
  "48fa416b-edc9-418d-9ad3-3f2c512d8d9e": "call_reason",
  "091cd650-8307-42ec-a2c3-063742c2215c": "caller_company",
  "c4e771e0-8356-4738-80c9-9d051c72a4e4": "caller_name",
};
const LIMITS = { next_action: 400, call_summary: 2000, call_outcome: 40, call_classification: 40,
  call_reason: 600, caller_company: 160, caller_name: 120 };
const NULL_IF_UNKNOWN = new Set(["call_reason", "caller_company", "caller_name"]);

/**
 * Convierte una conversación de Telnyx y sus insights en una fila.
 * Devuelve { ok:false, reason } si no es de la línea o si los insights aún no están listos.
 */
export function recordFromConversation(conversation, insightsBody) {
  const id = text(conversation?.id, 100);
  if (!id || id.length < 8) return { ok: false, reason: "conversation" };
  const meta = conversation?.metadata ?? {};
  if (meta.assistant_id && meta.assistant_id !== AUTOPILOT_ASSISTANT_ID) return { ok: false, reason: "assistant" };
  const agent = meta.telnyx_agent_target;
  // Si Telnyx dice el número del agente y no es la línea del Autopilot, no se guarda.
  if (digits(agent).length >= 10 && !sameLine(agent)) return { ok: false, reason: "line" };

  const items = Array.isArray(insightsBody?.data) ? insightsBody.data : [];
  const done = items.filter((x) => x?.status === "completed");
  if (!done.length) return { ok: false, reason: items.some((x) => x?.status === "failed") ? "insights_failed" : "pending" };

  const record = { conversation_id: id, line_phone: AUTOPILOT_LINE, direction: "inbound",
    caller_phone: text(meta.telnyx_end_user_target, 40), received_at: text(conversation.created_at, 40) };
  if (sameLine(meta.from) && meta.to && !sameLine(meta.to)) record.direction = "outbound";
  let found = 0;
  for (const item of done) {
    for (const ins of Array.isArray(item.conversation_insights) ? item.conversation_insights : []) {
      const col = INSIGHT_COLUMNS[ins?.insight_id];
      if (!col || record[col] != null) continue;
      const value = text(ins.result, 4000);
      record[col] = col === "caller_name" ? cleanCallerName(value)
        : col === "caller_company" ? cleanCompany(value)
        : col === "next_action" ? cleanNextAction(value)
        : NULL_IF_UNKNOWN.has(col) && unknown(value) ? null : text(value, LIMITS[col]);
      found++;
    }
  }
  if (!found) return { ok: false, reason: "no_known_insights" };
  return { ok: true, record };
}

async function telnyxGet(path, apiKey, fetchImpl, signal) {
  const res = await fetchImpl(`${TELNYX_API}${path}`, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" }, signal, cache: "no-store",
  });
  if (!res.ok) { const e = new Error(`telnyx_${res.status}`); e.status = res.status; throw e; }
  return res.json();
}

/**
 * Busca en Telnyx las conversaciones recientes del asistente del Autopilot y guarda las que falten.
 * Solo lee de Telnyx. Solo escribe en call_records (base de QA).
 */
export async function syncFromTelnyx(db, apiKey, { fetchImpl = fetch, days = 3, max = 15, timeoutMs = 6000, now = Date.now() } = {}) {
  const summary = { checked: 0, saved: 0, pending: 0, skipped: 0, error: null };
  if (!db || !apiKey) { summary.error = "not_configured"; return summary; }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const since = new Date(now - days * 86400000).toISOString();
    const qs = new URLSearchParams({
      "metadata->assistant_id": `eq.${AUTOPILOT_ASSISTANT_ID}`,
      created_at: `gte.${since}`, order: "created_at.desc", limit: String(Math.min(Math.max(1, max), 50)),
    });
    const list = await telnyxGet(`/ai/conversations?${qs}`, apiKey, fetchImpl, controller.signal);
    const conversations = (Array.isArray(list?.data) ? list.data : [])
      .filter((c) => c?.metadata?.telnyx_conversation_channel !== "web_chat");
    if (!conversations.length) return summary;

    const ids = conversations.map((c) => String(c.id));
    const [have] = await inTenant(db, AUTOPILOT_TENANT, [{
      text: "SELECT conversation_id FROM axiomos_commercial.call_records WHERE tenant_id = $1 AND conversation_id = ANY($2::text[])",
      params: [AUTOPILOT_TENANT, ids],
    }]);
    const known = new Set(have.map((r) => r.conversation_id));
    for (const conv of conversations) {
      if (known.has(String(conv.id))) continue;
      summary.checked++;
      const insights = await telnyxGet(`/ai/conversations/${encodeURIComponent(conv.id)}/conversations-insights`, apiKey, fetchImpl, controller.signal);
      const parsed = recordFromConversation(conv, insights);
      if (!parsed.ok) { if (parsed.reason === "pending") summary.pending++; else summary.skipped++; continue; }
      if ((await saveCall(db, parsed.record)) === "saved") summary.saved++;
    }
  } catch (cause) {
    const byStatus = { 401: "unauthorized", 403: "forbidden", 404: "not_found", 422: "bad_query", 429: "rate_limited" };
    summary.error = cause?.name === "AbortError" ? "timeout" : (cause?.status ? (byStatus[cause.status] ?? "http_error") : "failed");
  } finally {
    clearTimeout(timer);
  }
  await logDelivery(db, summary.error ? `sync_${summary.error}` : (summary.saved ? "sync_saved" : "sync_ok"), true, "api_sync");
  return summary;
}
