// Acceso a datos de Axira Asiste. Recibe `q(text, params) => Promise<rows>` para poder
// usarse con Neon en producción y con PGlite en las pruebas.
// TODA consulta filtra por tenant_id: una empresa nunca ve datos de otra.

import { approvalMatches, sendKey, textHash } from "./core.mjs";

/** @typedef {(text:string, params?:unknown[]) => Promise<Array<Record<string, any>>>} Q */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v) => UUID.test(String(v ?? ""));

/** @param {Q} q @param {any} [a] @param {any} [b] @param {any} [c] */
export async function getSettings(q, tenant) {
  const rows = await q(`SELECT enabled, monthly_limit, alert_ratio::float AS alert_ratio, price_in_per_m::float AS price_in_per_m,
      price_out_per_m::float AS price_out_per_m, business_name FROM axira_asiste.settings WHERE tenant_id = $1`, [tenant]);
  return rows[0] ?? { enabled: true, monthly_limit: 300, alert_ratio: 0.8, price_in_per_m: 0, price_out_per_m: 0, business_name: "AxiomAI Solutions" };
}

/** Consultas que contaron contra el límite este mes (las de caché y bloqueadas no cuentan). */
/** @param {Q} q @param {any} [a] @param {any} [b] @param {any} [c] */
export async function monthlyUsage(q, tenant, now = new Date()) {
  const rows = await q(`SELECT COUNT(*)::int AS n, COALESCE(SUM(input_tokens),0)::int AS tin, COALESCE(SUM(output_tokens),0)::int AS tout,
      COALESCE(SUM(cost_usd),0)::float AS cost
    FROM axira_asiste.consultations
    WHERE tenant_id = $1 AND status IN ('ok','error') AND created_at >= date_trunc('month', $2::timestamptz AT TIME ZONE 'America/Puerto_Rico') AT TIME ZONE 'America/Puerto_Rico'`,
    [tenant, now.toISOString()]);
  return { used: rows[0]?.n ?? 0, inputTokens: rows[0]?.tin ?? 0, outputTokens: rows[0]?.tout ?? 0, cost: rows[0]?.cost ?? 0 };
}

/** Respuesta reciente idéntica (misma pregunta y mismo contexto) para no pagar dos veces. */
/** @param {Q} q @param {any} [a] @param {any} [b] @param {any} [c] */
export async function cachedAdvice(q, tenant, hash, minutes = 30) {
  const rows = await q(`SELECT id, advice FROM axira_asiste.consultations
    WHERE tenant_id = $1 AND request_hash = $2 AND status = 'ok' AND advice IS NOT NULL AND created_at > now() - ($3::int * interval '1 minute')
    ORDER BY created_at DESC LIMIT 1`, [tenant, hash, minutes]);
  return rows[0] ?? null;
}

/** @param {Q} q @param {any} [a] @param {any} [b] @param {any} [c] */
export async function recordConsultation(q, c) {
  const rows = await q(`INSERT INTO axira_asiste.consultations
    (tenant_id, actor, actor_role, prospect_id, task, mode, question, selected_refs, request_hash, advice, status, error, model, input_tokens, output_tokens, cost_usd)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
    [c.tenant, c.actor, c.role, c.prospectId ?? null, c.task, c.mode, c.question, c.selectedRefs ?? [], c.hash,
      c.advice ? JSON.stringify(c.advice) : null, c.status, c.error ?? null, c.model ?? null, c.inputTokens ?? 0, c.outputTokens ?? 0, c.cost ?? 0]);
  return rows[0].id;
}

/** @param {Q} q @param {any} [a] @param {any} [b] @param {any} [c] */
export async function audit(q, e) {
  const rows = await q(`INSERT INTO axira_asiste.audit_log (tenant_id, actor, actor_role, action, prospect_id, draft_id, consultation_id, channel, result, detail)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING operation_id`,
    [e.tenant, e.actor, e.role, e.action, e.prospectId ?? null, e.draftId ?? null, e.consultationId ?? null, e.channel ?? null, e.result, JSON.stringify(e.detail ?? {})]);
  return rows[0].operation_id;
}

/** @param {Q} q @param {any} [a] @param {any} [b] @param {any} [c] */
export async function consultationHistory(q, tenant, prospectId, limit = 10) {
  return q(`SELECT id, task, mode, question, advice, status, actor, created_at FROM axira_asiste.consultations
    WHERE tenant_id = $1 AND prospect_id IS NOT DISTINCT FROM $2 AND status IN ('ok','cached') ORDER BY created_at DESC LIMIT $3`,
    [tenant, prospectId ?? null, limit]);
}

/** @param {Q} q @param {string} tenant @param {number|null} [prospectId] @param {number} [limit] */
export async function approvedKnowledge(q, tenant, prospectId = null, limit = 30) {
  return q(`SELECT kind, title, body FROM axira_asiste.knowledge
    WHERE tenant_id = $1 AND status = 'aprobada' AND (prospect_id IS NULL OR prospect_id = $2)
    ORDER BY kind, updated_at DESC LIMIT $3`, [tenant, prospectId, limit]);
}

// ───────────── Borradores y envíos ─────────────

/** @param {Q} q @param {any} [a] @param {any} [b] @param {any} [c] */
export async function createDraft(q, { tenant, prospectId, consultationId, text, actor }) {
  const rows = await q(`INSERT INTO axira_asiste.drafts (tenant_id, prospect_id, consultation_id, text, created_by)
    VALUES ($1,$2,$3,$4,$5) RETURNING id`, [tenant, prospectId, isUuid(consultationId) ? consultationId : null, text, actor]);
  return rows[0].id;
}

/** Guarda una edición. Si el texto cambia, CUALQUIER aprobación anterior queda anulada. */
/** @param {Q} q @param {any} [a] @param {any} [b] @param {any} [c] */
export async function updateDraftText(q, { tenant, draftId, text }) {
  const rows = await q(`UPDATE axira_asiste.drafts SET
      approved_hash = CASE WHEN text = $3 THEN approved_hash ELSE NULL END,
      approved_by   = CASE WHEN text = $3 THEN approved_by ELSE NULL END,
      approved_at   = CASE WHEN text = $3 THEN approved_at ELSE NULL END,
      status        = CASE WHEN status = 'aprobado' AND text <> $3 THEN 'borrador' ELSE status END,
      text = $3, updated_at = now()
    WHERE tenant_id = $1 AND id = $2 AND status IN ('borrador','aprobado','fallido') RETURNING id, status`, [tenant, draftId, text]);
  return rows[0] ?? null;
}

/** @param {Q} q @param {any} [a] @param {any} [b] @param {any} [c] */
export async function getDraft(q, tenant, draftId) {
  if (!isUuid(draftId)) return null;
  const rows = await q(`SELECT id, prospect_id::text AS prospect_id, text, status, approved_hash, send_key FROM axira_asiste.drafts WHERE tenant_id = $1 AND id = $2`, [tenant, draftId]);
  return rows[0] ?? null;
}

/**
 * Aprobación + reserva atómica del envío. Solo una petición puede ganar:
 * - el texto debe ser EXACTAMENTE el que se mostró en la vista previa (hash),
 * - el borrador debe estar en borrador/aprobado/fallido,
 * - send_key es UNIQUE: el mismo texto aprobado no puede salir dos veces.
 * Devuelve el borrador reservado (status 'enviando') o el motivo del rechazo.
 */
/** @param {Q} q @param {any} [a] @param {any} [b] @param {any} [c] */
/** @returns {Promise<{ok:true,draft:Record<string,any>,reason?:undefined,error?:undefined}|{ok:false,reason:string,error:string,draft?:undefined}>} */
export async function claimSend(q, { tenant, draftId, text, previewHash, actor }) {
  if (!approvalMatches(previewHash, text)) return { ok: false, reason: "cambio", error: "El mensaje cambió después de la vista previa. Revísalo y autorízalo otra vez." };
  const draft = await getDraft(q, tenant, draftId);
  if (!draft) return { ok: false, reason: "no_existe", error: "No se encontró el borrador." };
  if (draft.text !== text) return { ok: false, reason: "cambio", error: "El borrador guardado no coincide con lo que autorizaste. Guarda y revisa otra vez." };
  const key = sendKey(draftId, text);
  try {
    const rows = await q(`UPDATE axira_asiste.drafts SET status = 'enviando', approved_hash = $3, approved_by = $4, approved_at = now(), send_key = $5, updated_at = now()
      WHERE tenant_id = $1 AND id = $2 AND text = $6 AND status IN ('borrador','aprobado','fallido') RETURNING id, prospect_id::text AS prospect_id`,
      [tenant, draftId, textHash(text), actor, key, text]);
    if (!rows[0]) return { ok: false, reason: "estado", error: draft.status === "enviado" ? "Este mensaje ya se envió." : "Este borrador ya se está enviando o fue descartado." };
    return { ok: true, draft: rows[0] };
  } catch (error) {
    if (String(error?.code) === "23505" || /unique|duplicate/i.test(String(error?.message))) return { ok: false, reason: "duplicado", error: "Este mensaje ya se envió." };
    throw error;
  }
}

/** Resultado del proveedor. 'enviado' = WhatsApp lo aceptó (la entrega la confirma Meta después). */
/** @param {Q} q @param {any} [a] @param {any} [b] @param {any} [c] */
export async function finishSend(q, { tenant, draftId, ok, result }) {
  await q(`UPDATE axira_asiste.drafts SET status = $3, sent_at = CASE WHEN $3 = 'enviado' THEN now() ELSE sent_at END,
      send_key = CASE WHEN $3 = 'fallido' THEN NULL ELSE send_key END, provider_result = $4, updated_at = now()
    WHERE tenant_id = $1 AND id = $2 AND status = 'enviando'`, [tenant, draftId, ok ? "enviado" : "fallido", String(result ?? "").slice(0, 300)]);
}

/** @param {Q} q @param {any} [a] @param {any} [b] @param {any} [c] */
export async function discardDraft(q, { tenant, draftId }) {
  const rows = await q(`UPDATE axira_asiste.drafts SET status = 'descartado', updated_at = now()
    WHERE tenant_id = $1 AND id = $2 AND status IN ('borrador','aprobado','fallido') RETURNING id`, [tenant, draftId]);
  return Boolean(rows[0]);
}

// ───────────── Correcciones y memoria ─────────────

/** @param {Q} q @param {any} [a] @param {any} [b] @param {any} [c] */
export async function saveCorrection(q, { tenant, prospectId, messageRef, note, scope, actor }) {
  const rows = await q(`INSERT INTO axira_asiste.corrections (tenant_id, prospect_id, message_ref, note, scope, created_by)
    VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, status`, [tenant, prospectId ?? null, messageRef ?? null, note, scope === "general" ? "general" : "cliente", actor]);
  return rows[0];
}

/** @param {Q} q @param {any} [a] @param {any} [b] @param {any} [c] */
export async function listKnowledge(q, tenant) {
  return q(`SELECT id, kind, title, body, status, created_by, approved_by, updated_at FROM axira_asiste.knowledge
    WHERE tenant_id = $1 AND status <> 'archivada' ORDER BY status, kind, updated_at DESC LIMIT 200`, [tenant]);
}
/** @param {Q} q @param {any} [a] @param {any} [b] @param {any} [c] */
export async function listPendingCorrections(q, tenant) {
  return q(`SELECT id, prospect_id::text AS prospect_id, note, scope, status, created_by, created_at FROM axira_asiste.corrections
    WHERE tenant_id = $1 AND status = 'pendiente' ORDER BY created_at DESC LIMIT 100`, [tenant]);
}
/** @param {Q} q @param {any} [a] @param {any} [b] @param {any} [c] */
export async function addKnowledge(q, { tenant, kind, title, body, actor, approve }) {
  const rows = await q(`INSERT INTO axira_asiste.knowledge (tenant_id, kind, title, body, status, created_by, approved_by)
    VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, status`, [tenant, kind, title, body, approve ? "aprobada" : "pendiente", actor, approve ? actor : null]);
  return rows[0];
}
/** @param {Q} q @param {any} [a] @param {any} [b] @param {any} [c] */
export async function setKnowledgeStatus(q, { tenant, id, status, actor }) {
  const rows = await q(`UPDATE axira_asiste.knowledge SET status = $3, approved_by = CASE WHEN $3 = 'aprobada' THEN $4 ELSE approved_by END, updated_at = now()
    WHERE tenant_id = $1 AND id = $2 RETURNING id`, [tenant, id, status, actor]);
  return Boolean(rows[0]);
}
/** @param {Q} q @param {any} [a] @param {any} [b] @param {any} [c] */
export async function reviewCorrection(q, { tenant, id, status, actor }) {
  const rows = await q(`UPDATE axira_asiste.corrections SET status = $3, reviewed_by = $4, reviewed_at = now()
    WHERE tenant_id = $1 AND id = $2 AND status = 'pendiente' RETURNING id, note, scope`, [tenant, id, status, actor]);
  return rows[0] ?? null;
}
