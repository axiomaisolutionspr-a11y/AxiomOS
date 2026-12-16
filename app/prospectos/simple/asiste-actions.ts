"use server";

// Axira Asiste — acciones del servidor. Todo pasa por aquí:
// sesión y permisos se validan en el servidor, cada consulta y envío queda auditado,
// y ningún texto sale al cliente sin la autorización explícita de una persona.

import { cookies } from "next/headers";
import { createHash, timingSafeEqual } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { revalidatePath } from "next/cache";
import {
  buildBusinessContext, buildContactContext, can, detectAttention, estimateCost, looksLikeInjection, normalizeMode, quotaCheck,
  requestHash, systemInstructions, textHash, validateQuestion,
} from "../../lib/axira-asiste/core.mjs";
import * as store from "../../lib/axira-asiste/store.mjs";
import { askModel, type Advice } from "../../lib/axira-asiste/model";
import { validateMessage, whatsappWindow } from "../../lib/crm-outreach.mjs";
import { cleanCallerName, cleanCompany } from "../../lib/insight-clean.mjs";
import { STAGES, cleanNotes, phoneKey, type Channel } from "../../lib/crm/model";
import { sendCrmWhatsApp } from "./whatsapp-reply";
import { loadCurrentOffers } from "../../lib/axira-offers-store.js";
import { offersKnowledge } from "../../lib/axira-offers-policy.js";

const TENANT = process.env.AXIOMOS_TENANT_ID || "axiomai";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type Q = (text: string, params?: unknown[]) => Promise<Row[]>;
type Session = { actor: string; role: string; tenant: string };
type Msg = { id: string; text: string; at: string; channel: Channel; incoming: boolean };

async function session(): Promise<Session | null> {
  const pin = process.env.AXIOMOS_CRM_ACCESS_PIN;
  const cookie = (await cookies()).get("axiomos_crm_session")?.value;
  if (!pin || !cookie) return null;
  const expected = createHash("sha256").update(`axiomos-crm:${pin}`).digest("hex");
  if (cookie.length !== expected.length || !timingSafeEqual(Buffer.from(cookie), Buffer.from(expected))) return null;
  // Hoy el CRM tiene un solo acceso (PIN del dueño) = administrador.
  // Cuando se activen usuarios individuales, el rol vendrá de axiomos_identity.memberships.
  return { actor: "Propietario (PIN del CRM)", role: "administrador", tenant: TENANT };
}

function db(): Q | null {
  if (!process.env.DATABASE_URL) return null;
  const sql = neon(process.env.DATABASE_URL);
  return (text, params = []) => sql.query(text, params) as Promise<Row[]>;
}

/** Mismo nombre que muestra el CRM: si no hay nombre real, usa el de perfil de WhatsApp (sin verificar). */
function displayName(rawName: unknown, notes: unknown) {
  const name = cleanCallerName(rawName) || "";
  if (name && name !== "Contacto de WhatsApp" && name !== "Contacto sin identificar") return name;
  const profile = String(notes ?? "").match(/Nombre de perfil\s*\(sin verificar\):\s*([^\n\r]+)/i)?.[1]?.trim();
  return profile ? `${profile.slice(0, 80)} (sin verificar)` : name || "Contacto sin identificar";
}

const fail = (error: string) => ({ ok: false as const, error });
const NOT_INSTALLED = "Axira Asiste todavía no está instalado en esta base de datos.";
const isMissing = (e: unknown) => /axira_asiste|does not exist/i.test(e instanceof Error ? e.message : String(e));

async function guard(action: string) {
  const s = await session();
  if (!s) return { error: "Tu sesión venció. Vuelve a entrar al CRM." } as const;
  if (!can(s.role, action)) return { error: "Tu usuario no tiene permiso para esta acción." } as const;
  const q = db();
  if (!q) return { error: "No se pudo conectar con el CRM." } as const;
  return { s, q } as const;
}

/** Cliente + historial completo (WhatsApp y llamadas) leído del servidor, nunca del navegador. */
async function loadContact(q: Q, id: string) {
  const rows = await q(`SELECT id::text AS id, caller_name, caller_phone, caller_company, prospect_key, crm_stage, assigned_to, follow_up_at, crm_notes
    FROM prospects WHERE id = $1 LIMIT 1`, [id]);
  const p = rows[0];
  if (!p) return null;
  const key = phoneKey(p.caller_phone || String(p.prospect_key || "").replace(/^phone:/, ""));
  const [wa, calls] = await Promise.all([
    key.length === 10 ? q(`SELECT id::text AS id, role, message, created_at FROM whatsapp_messages
        WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone,''), '\\D', '', 'g'), 10) = $1 ORDER BY created_at DESC, id DESC LIMIT 400`, [key]) : Promise.resolve([]),
    q(`SELECT id::text AS id, created_at, call_summary, call_reason FROM call_leads WHERE prospect_id = $1 ORDER BY created_at DESC LIMIT 50`, [id]),
  ]);
  const messages: Msg[] = [
    ...wa.map(w => ({ id: `wa-${w.id}`, text: String(w.message ?? ""), at: new Date(w.created_at).toISOString(), channel: "WhatsApp" as Channel, incoming: w.role === "user" })),
    ...calls.map(c => ({ id: `call-${c.id}`, text: String(c.call_summary || c.call_reason || "Llamada"), at: new Date(c.created_at).toISOString(), channel: "Llamada" as Channel, incoming: true })),
  ];
  const lastUser = wa.find(w => w.role === "user")?.created_at ?? null;
  return {
    contact: { id: p.id, name: displayName(p.caller_name, p.crm_notes), company: cleanCompany(p.caller_company) || "",
      stage: STAGES.includes(p.crm_stage) ? p.crm_stage : "Nuevo", assignee: p.assigned_to || "", followUpAt: p.follow_up_at ? new Date(p.follow_up_at).toISOString() : null,
      notes: cleanNotes(String(p.crm_notes || "")), phone: p.caller_phone || "" },
    messages,
    lastUserAt: lastUser ? new Date(lastUser).toISOString() : null,
  };
}

export type AskResult =
  | { ok: true; consultationId: string; advice: Advice; refs: Record<string, string>; cached: boolean; warning: string | null; injection: boolean; knowledge?: Array<{ title: string; body: string }> }
  | { ok: false; error: string };

/**
 * Consultar a Axira sobre un cliente (o revisar una respuesta).
 * task 'revision' exige seleccionar el mensaje de la empresa a revisar.
 */
export async function askAxira(input: { prospectId: string; question: string; mode?: string; selectedIds?: string[]; task?: "consulta" | "revision" }): Promise<AskResult> {
  const g = await guard("consultar");
  if ("error" in g) return fail(g.error!);
  const { s, q } = g;
  if (!/^\d+$/.test(String(input.prospectId))) return fail("El cliente no es válido.");
  const task = input.task === "revision" ? "revision" : "consulta";
  const question = validateQuestion(input.question || (task === "revision" ? "Revisa esta respuesta de Axira." : ""));
  if (!question.ok || !question.value) return fail(question.error!);
  const mode = normalizeMode(input.mode);
  if (mode === "redaccion" && !can(s.role, "redactar")) return fail("Tu usuario no puede pedir borradores.");
  const selectedIds = (input.selectedIds ?? []).map(String).filter(x => /^(wa|call)-\d+$/.test(x)).slice(0, 20);
  if (task === "revision" && !selectedIds.length) return fail("Selecciona el mensaje que quieres revisar.");
  try {
    const [settings, usage] = await Promise.all([store.getSettings(q, s.tenant), store.monthlyUsage(q, s.tenant)]);
    const quota = quotaCheck({ enabled: settings.enabled, used: usage.used, limit: settings.monthly_limit, alertAt: settings.alert_ratio });
    const loaded = await loadContact(q, input.prospectId);
    if (!loaded) return fail("No se encontró el cliente.");
    const stored = (await store.approvedKnowledge(q, s.tenant, Number(input.prospectId))) as Array<{ title: string; body: string }>;
    // Los precios aprobados en el CRM (ofertas vigentes) van primero: así Axira nunca dice que no hay precios aprobados.
    const prices = offersKnowledge(await loadCurrentOffers("whatsapp").catch(() => null));
    const knowledge = prices ? [prices, ...stored] : stored;
    const kb = knowledge.map(k => ({ title: String(k.title), body: String(k.body) }));
    const ctx = buildContactContext(loaded.contact, loaded.messages, { selectedIds, knowledge });
    const injection = loaded.messages.some(m => m.incoming && looksLikeInjection(m.text));
    const hash = requestHash([s.tenant, input.prospectId, task, mode, question.value, selectedIds, textHash(ctx.text)]);
    const base = { tenant: s.tenant, actor: s.actor, role: s.role, prospectId: Number(input.prospectId), task, mode, question: question.value, selectedRefs: selectedIds, hash };

    const cached = await store.cachedAdvice(q, s.tenant, hash);
    if (cached?.advice) {
      const id = await store.recordConsultation(q, { ...base, status: "cached", advice: cached.advice });
      return { ok: true, consultationId: id, advice: cached.advice as Advice, refs: ctx.refs, cached: true, warning: quota.ok ? quota.warning ?? null : null, injection, knowledge: kb };
    }
    if (!quota.ok) {
      await store.recordConsultation(q, { ...base, status: "blocked", error: quota.reason });
      return fail(quota.message!);
    }
    const instructions = systemInstructions({ businessName: settings.business_name, mode, task });
    const result = await askModel(instructions, ctx.text, question.value, ctx.refs);
    const cost = estimateCost(result.inputTokens, result.outputTokens, { inPerM: settings.price_in_per_m, outPerM: settings.price_out_per_m });
    if (!result.ok) {
      await store.recordConsultation(q, { ...base, status: "error", error: result.error, model: result.model, inputTokens: result.inputTokens, outputTokens: result.outputTokens, cost });
      return fail(result.error);
    }
    const id = await store.recordConsultation(q, { ...base, status: "ok", advice: result.advice, model: result.model, inputTokens: result.inputTokens, outputTokens: result.outputTokens, cost });
    console.info("AXIRA_ASISTE_CONSULTA", { task, mode, tokens: result.inputTokens + result.outputTokens });
    return { ok: true, consultationId: id, advice: result.advice, refs: ctx.refs, cached: false, warning: quota.warning ?? null, injection, knowledge: kb };
  } catch (error) {
    console.error("AXIRA_ASISTE_ASK_FAILED", { error: error instanceof Error ? error.message.slice(0, 200) : "error" });
    return fail(isMissing(error) ? NOT_INSTALLED : "No se pudo completar la consulta. Intenta otra vez.");
  }
}

/** Carga liviana de todos los clientes para el Centro de Atención (sin IA, sin costo). */
async function loadAll(q: Q) {
  const [prospects, wa, calls] = await Promise.all([
    q(`SELECT id::text AS id, caller_name, caller_phone, prospect_key, crm_stage, follow_up_at, crm_notes FROM prospects ORDER BY last_seen_at DESC LIMIT 200`),
    q(`SELECT id::text AS id, phone, role, message, created_at FROM whatsapp_messages ORDER BY created_at DESC, id DESC LIMIT 2000`),
    q(`SELECT id::text AS id, prospect_id::text AS prospect_id, created_at, call_summary, call_reason FROM call_leads WHERE prospect_id IS NOT NULL ORDER BY created_at DESC LIMIT 1000`),
  ]);
  return prospects.map(p => {
    const key = phoneKey(p.caller_phone || String(p.prospect_key || "").replace(/^phone:/, ""));
    const messages: Msg[] = [
      ...(key ? wa.filter(w => phoneKey(String(w.phone)) === key) : []).map(w => ({ id: `wa-${w.id}`, text: String(w.message ?? ""), at: new Date(w.created_at).toISOString(), channel: "WhatsApp" as Channel, incoming: w.role === "user" })),
      ...calls.filter(c => c.prospect_id === p.id).map(c => ({ id: `call-${c.id}`, text: String(c.call_summary || c.call_reason || "Llamada"), at: new Date(c.created_at).toISOString(), channel: "Llamada" as Channel, incoming: true })),
    ];
    return { id: p.id, name: displayName(p.caller_name, p.crm_notes), stage: STAGES.includes(p.crm_stage) ? p.crm_stage : "Nuevo",
      followUpAt: p.follow_up_at ? new Date(p.follow_up_at).toISOString() : null, messages };
  });
}

export async function getAttentionCenter() {
  const g = await guard("consultar");
  if ("error" in g) return fail(g.error!);
  try {
    const contacts = await loadAll(g.q);
    return { ok: true as const, cases: detectAttention(contacts) };
  } catch (error) {
    console.error("AXIRA_ASISTE_CENTER_FAILED", { error: error instanceof Error ? error.message.slice(0, 200) : "error" });
    return fail("No se pudo preparar el Centro de Atención.");
  }
}

/** Preguntas sobre el negocio completo ("¿a quién le doy seguimiento hoy?"). */
export async function askBusiness(questionText: string): Promise<AskResult> {
  const g = await guard("consultar");
  if ("error" in g) return fail(g.error!);
  const { s, q } = g;
  const question = validateQuestion(questionText);
  if (!question.ok || !question.value) return fail(question.error!);
  try {
    const [settings, usage, contacts] = await Promise.all([store.getSettings(q, s.tenant), store.monthlyUsage(q, s.tenant), loadAll(q)]);
    const cases = detectAttention(contacts);
    const context = buildBusinessContext(cases, contacts);
    const refs: Record<string, string> = Object.fromEntries(cases.slice(0, 40).map((c, i) => [`C${i + 1}`, c.contactId]));
    const hash = requestHash([s.tenant, "general", question.value, textHash(context)]);
    const base = { tenant: s.tenant, actor: s.actor, role: s.role, prospectId: null, task: "general", mode: "consulta", question: question.value, hash };
    const cached = await store.cachedAdvice(q, s.tenant, hash);
    if (cached?.advice) {
      const id = await store.recordConsultation(q, { ...base, status: "cached", advice: cached.advice });
      return { ok: true, consultationId: id, advice: cached.advice as Advice, refs, cached: true, warning: null, injection: false };
    }
    const quota = quotaCheck({ enabled: settings.enabled, used: usage.used, limit: settings.monthly_limit, alertAt: settings.alert_ratio });
    if (!quota.ok) { await store.recordConsultation(q, { ...base, status: "blocked", error: quota.reason }); return fail(quota.message!); }
    const result = await askModel(systemInstructions({ businessName: settings.business_name, task: "general" }), context, question.value, {});
    const cost = estimateCost(result.inputTokens, result.outputTokens, { inPerM: settings.price_in_per_m, outPerM: settings.price_out_per_m });
    if (!result.ok) { await store.recordConsultation(q, { ...base, status: "error", error: result.error, model: result.model, inputTokens: result.inputTokens, outputTokens: result.outputTokens, cost }); return fail(result.error); }
    const advice = { ...result.advice, borradores: [] }; // en preguntas generales no hay a quién enviarle un borrador
    const id = await store.recordConsultation(q, { ...base, status: "ok", advice, model: result.model, inputTokens: result.inputTokens, outputTokens: result.outputTokens, cost });
    return { ok: true, consultationId: id, advice, refs, cached: false, warning: quota.warning ?? null, injection: false };
  } catch (error) {
    console.error("AXIRA_ASISTE_BUSINESS_FAILED", { error: error instanceof Error ? error.message.slice(0, 200) : "error" });
    return fail(isMissing(error) ? NOT_INSTALLED : "No se pudo completar la consulta.");
  }
}

export async function getAsisteHistory(prospectId: string | null) {
  const g = await guard("consultar");
  if ("error" in g) return fail(g.error!);
  if (prospectId !== null && !/^\d+$/.test(prospectId)) return fail("El cliente no es válido.");
  try {
    const rows = await store.consultationHistory(g.q, g.s.tenant, prospectId === null ? null : Number(prospectId));
    const usage = await store.monthlyUsage(g.q, g.s.tenant);
    const settings = await store.getSettings(g.q, g.s.tenant);
    return { ok: true as const, role: g.s.role, usage: { used: usage.used, limit: settings.monthly_limit, enabled: settings.enabled },
      items: rows.map((r: Row) => ({ id: String(r.id), task: String(r.task), question: String(r.question), resumen: String((r.advice as Advice | null)?.resumen ?? ""), at: new Date(r.created_at).toISOString() })) };
  } catch (error) {
    return fail(isMissing(error) ? NOT_INSTALLED : "No se pudo cargar el historial.");
  }
}

// ───────────── Borradores, vista previa y envío autorizado ─────────────

export async function saveAsisteDraft(input: { prospectId: string; consultationId?: string; draftId?: string; text: string }) {
  const g = await guard("redactar");
  if ("error" in g) return fail(g.error!);
  const msg = validateMessage(input.text);
  if (!msg.ok || !msg.value) return fail(msg.error!);
  if (!/^\d+$/.test(String(input.prospectId))) return fail("El cliente no es válido.");
  try {
    if (input.draftId) {
      if (!store.isUuid(input.draftId)) return fail("El borrador no es válido.");
      const updated = await store.updateDraftText(g.q, { tenant: g.s.tenant, draftId: input.draftId, text: msg.value });
      if (!updated) return fail("Este borrador ya no se puede editar.");
      return { ok: true as const, draftId: input.draftId };
    }
    const draftId = await store.createDraft(g.q, { tenant: g.s.tenant, prospectId: Number(input.prospectId), consultationId: input.consultationId, text: msg.value, actor: g.s.actor });
    await store.audit(g.q, { tenant: g.s.tenant, actor: g.s.actor, role: g.s.role, action: "guardar_borrador", prospectId: Number(input.prospectId), draftId, consultationId: store.isUuid(input.consultationId) ? input.consultationId : null, channel: "whatsapp", result: "ok" });
    return { ok: true as const, draftId: String(draftId) };
  } catch (error) {
    return fail(isMissing(error) ? NOT_INSTALLED : "No se pudo guardar el borrador.");
  }
}

/**
 * Vista previa obligatoria antes de enviar: destinatario, canal, texto exacto y advertencias.
 * Devuelve la huella del texto; el envío solo se acepta con esa misma huella.
 */
export async function previewAsisteSend(draftId: string) {
  const g = await guard("enviar");
  if ("error" in g) return fail(g.error!);
  try {
    const draft = await store.getDraft(g.q, g.s.tenant, draftId);
    if (!draft) return fail("No se encontró el borrador.");
    if (draft.status === "enviado") return fail("Este mensaje ya se envió.");
    const loaded = await loadContact(g.q, draft.prospect_id);
    if (!loaded) return fail("No se encontró el cliente.");
    const warnings: string[] = [];
    const win = whatsappWindow(loaded.lastUserAt);
    if (!win.open) warnings.push(win.reason === "sin_mensajes"
      ? "Este cliente nunca le escribió al WhatsApp de la empresa: WhatsApp no permite mensajes libres. No se podrá enviar."
      : "Pasaron más de 24 horas desde el último mensaje del cliente: WhatsApp no permite mensajes libres. Usa la plantilla de seguimiento.");
    if (loaded.contact.stage === "Perdido") warnings.push("El cliente está marcado como Perdido.");
    if (/\$\s?\d|descuento|gratis|garantiz/i.test(draft.text)) warnings.push("El mensaje menciona precio, descuento o garantía: confirma que esté autorizado.");
    if (/https?:\/\//i.test(draft.text)) warnings.push("El mensaje incluye un enlace: verifica que sea el correcto.");
    return { ok: true as const, preview: { draftId: String(draft.id), recipient: loaded.contact.name, phone: loaded.contact.phone, channel: "WhatsApp de la empresa (787-450-3679)",
      text: String(draft.text), previewHash: textHash(String(draft.text)), canSend: win.open, warnings } };
  } catch (error) {
    return fail(isMissing(error) ? NOT_INSTALLED : "No se pudo preparar la vista previa.");
  }
}

/** Envío autorizado. Reutiliza el envío existente del CRM (mismo número, misma ventana de 24 h, mismo registro). */
export async function sendAsisteDraft(input: { draftId: string; text: string; previewHash: string }) {
  const g = await guard("enviar");
  if ("error" in g) return fail(g.error!);
  const { s, q } = g;
  const msg = validateMessage(input.text);
  if (!msg.ok || !msg.value) return fail(msg.error!);
  try {
    const claim = await store.claimSend(q, { tenant: s.tenant, draftId: input.draftId, text: msg.value, previewHash: input.previewHash, actor: s.actor });
    if (!claim.ok) {
      await store.audit(q, { tenant: s.tenant, actor: s.actor, role: s.role, action: "enviar", draftId: store.isUuid(input.draftId) ? input.draftId : null, channel: "whatsapp", result: `rechazado:${claim.reason}` });
      return fail(claim.error);
    }
    const prospectId = String(claim.draft.prospect_id);
    // Fuera de producción (QA/Preview) solo se permite enviar a teléfonos de prueba, nunca a clientes reales.
    if (process.env.VERCEL_ENV !== "production") {
      const allowed = (process.env.AXIRA_ASISTE_TEST_PHONES || "7872320132").split(",").map(x => phoneKey(x)).filter(Boolean);
      const target = await loadContact(q, prospectId);
      if (!target || !allowed.includes(phoneKey(target.contact.phone))) {
        await store.finishSend(q, { tenant: s.tenant, draftId: input.draftId, ok: false, result: "bloqueado en QA: no es un teléfono de prueba" });
        await store.audit(q, { tenant: s.tenant, actor: s.actor, role: s.role, action: "enviar", prospectId: Number(prospectId), draftId: input.draftId, channel: "whatsapp", result: "bloqueado_qa" });
        return fail("Ambiente de prueba: solo se puede enviar a un teléfono de prueba. No se envió nada.");
      }
    }
    const res = await sendCrmWhatsApp(prospectId, msg.value!);
    // Si WhatsApp lo aceptó pero no se pudo guardar, igual cuenta como enviado (nunca se reintenta).
    const delivered = res.ok || /salió/i.test(res.error ?? "");
    await store.finishSend(q, { tenant: s.tenant, draftId: input.draftId, ok: delivered, result: res.ok ? "aceptado por WhatsApp" : res.error });
    await store.audit(q, { tenant: s.tenant, actor: s.actor, role: s.role, action: "enviar", prospectId: Number(prospectId), draftId: input.draftId, channel: "whatsapp",
      result: delivered ? "enviado" : "fallido", detail: { textHash: textHash(msg.value), error: res.ok ? null : res.error } });
    try { revalidatePath("/prospectos/simple"); } catch { /* ya terminó */ }
    return delivered ? { ok: true as const, status: "Enviado: WhatsApp lo aceptó. La entrega la confirma WhatsApp después." } : fail(res.error || "No se pudo enviar.");
  } catch (error) {
    console.error("AXIRA_ASISTE_SEND_FAILED", { error: error instanceof Error ? error.message.slice(0, 200) : "error" });
    return fail(isMissing(error) ? NOT_INSTALLED : "No pudimos confirmar el envío. Revisa la conversación antes de intentar otra vez.");
  }
}

export async function discardAsisteDraft(draftId: string) {
  const g = await guard("redactar");
  if ("error" in g) return fail(g.error!);
  if (!store.isUuid(draftId)) return fail("El borrador no es válido.");
  const ok = await store.discardDraft(g.q, { tenant: g.s.tenant, draftId });
  // La auditoría debe mostrar también los borradores descartados.
  await store.audit(g.q, { tenant: g.s.tenant, actor: g.s.actor, role: g.s.role, action: "descartar", draftId, channel: "whatsapp", result: ok ? "ok" : "no_disponible" }).catch(() => {});
  return ok ? { ok: true as const } : fail("Este borrador ya no se puede descartar.");
}

// ───────────── Correcciones y memoria de la empresa ─────────────

export async function saveAsisteCorrection(input: { prospectId: string; messageRef?: string; note: string; scope: "cliente" | "general" }) {
  const g = await guard("consultar");
  if ("error" in g) return fail(g.error!);
  const note = String(input.note ?? "").trim().slice(0, 2000);
  if (!note) return fail("Escribe la corrección.");
  try {
    const row = await store.saveCorrection(g.q, { tenant: g.s.tenant, prospectId: /^\d+$/.test(input.prospectId) ? Number(input.prospectId) : null,
      messageRef: input.messageRef?.slice(0, 40), note, scope: input.scope, actor: g.s.actor });
    await store.audit(g.q, { tenant: g.s.tenant, actor: g.s.actor, role: g.s.role, action: "correccion", prospectId: /^\d+$/.test(input.prospectId) ? Number(input.prospectId) : null, result: "pendiente", detail: { scope: input.scope } });
    return { ok: true as const, status: String(row.status) };
  } catch (error) {
    return fail(isMissing(error) ? NOT_INSTALLED : "No se pudo guardar la corrección.");
  }
}

export async function getAsisteMemory() {
  const g = await guard("aprobar_correcciones");
  if ("error" in g) return fail(g.error!);
  try {
    const [knowledge, corrections] = await Promise.all([store.listKnowledge(g.q, g.s.tenant), store.listPendingCorrections(g.q, g.s.tenant)]);
    return { ok: true as const, knowledge: knowledge.map((k: Row) => ({ id: String(k.id), kind: String(k.kind), title: String(k.title), body: String(k.body), status: String(k.status) })),
      corrections: corrections.map((c: Row) => ({ id: String(c.id), note: String(c.note), scope: String(c.scope) })) };
  } catch (error) {
    return fail(isMissing(error) ? NOT_INSTALLED : "No se pudo cargar la memoria.");
  }
}

const KINDS = ["servicio", "precio", "politica", "faq", "estilo", "argumento", "respuesta_aprobada"];
export async function addAsisteKnowledge(input: { kind: string; title: string; body: string }) {
  const g = await guard("aprobar_correcciones");
  if ("error" in g) return fail(g.error!);
  const title = String(input.title ?? "").trim().slice(0, 200), body = String(input.body ?? "").trim().slice(0, 4000);
  if (!KINDS.includes(input.kind) || !title || !body) return fail("Completa el tipo, el título y el contenido.");
  try {
    await store.addKnowledge(g.q, { tenant: g.s.tenant, kind: input.kind, title, body, actor: g.s.actor, approve: true });
    await store.audit(g.q, { tenant: g.s.tenant, actor: g.s.actor, role: g.s.role, action: "memoria_agregar", result: "aprobada", detail: { kind: input.kind, title } });
    return { ok: true as const };
  } catch (error) { return fail(isMissing(error) ? NOT_INSTALLED : "No se pudo guardar."); }
}

export async function reviewAsisteItem(input: { type: "knowledge" | "correction"; id: string; decision: "aprobar" | "rechazar" | "archivar" }) {
  const g = await guard("aprobar_correcciones");
  if ("error" in g) return fail(g.error!);
  if (!store.isUuid(input.id)) return fail("Elemento no válido.");
  try {
    let ok = false;
    if (input.type === "knowledge") ok = await store.setKnowledgeStatus(g.q, { tenant: g.s.tenant, id: input.id, status: input.decision === "aprobar" ? "aprobada" : "archivada", actor: g.s.actor });
    else {
      const row = await store.reviewCorrection(g.q, { tenant: g.s.tenant, id: input.id, status: input.decision === "aprobar" ? "aprobada" : "rechazada", actor: g.s.actor });
      ok = Boolean(row);
      // Una corrección general aprobada pasa a la memoria como política (así guía a Axira Asiste).
      if (row && input.decision === "aprobar") await store.addKnowledge(g.q, { tenant: g.s.tenant, kind: "politica", title: "Corrección aprobada", body: String(row.note), actor: g.s.actor, approve: true });
    }
    await store.audit(g.q, { tenant: g.s.tenant, actor: g.s.actor, role: g.s.role, action: `revisar_${input.type}`, result: ok ? input.decision : "sin_cambios" });
    return ok ? { ok: true as const } : fail("No se pudo actualizar.");
  } catch (error) { return fail(isMissing(error) ? NOT_INSTALLED : "No se pudo actualizar."); }
}
