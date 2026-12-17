"use server";

import { cookies } from "next/headers";
import { createHash, timingSafeEqual } from "node:crypto";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { revalidatePath } from "next/cache";
import { sendWhatsAppText, type WhatsAppRecipient } from "../../lib/whatsapp-send";
import { isOptOutText, recipientFromIdentity } from "../../lib/axira-followups.mjs";
import { contactDisplayName, renderFollowupTemplate, templateName, templateStatusLabel, validateMessage, whatsappWindow, windowErrorMessage } from "../../lib/crm-outreach.mjs";
import { followupTemplateState, sendFollowupTemplate, submitFollowupTemplate } from "../../lib/whatsapp-templates";

async function crmSessionOk() {
  const pin = process.env.AXIOMOS_CRM_ACCESS_PIN;
  const cookie = (await cookies()).get("axiomos_crm_session")?.value;
  if (!pin || !cookie) return false;
  const expected = createHash("sha256").update(`axiomos-crm:${pin}`).digest("hex");
  return cookie.length === expected.length && timingSafeEqual(Buffer.from(cookie), Buffer.from(expected));
}

/**
 * Envía un WhatsApp al cliente desde el número de la empresa (la misma conexión de Axira),
 * nunca desde el WhatsApp personal del teléfono. Queda guardado en la conversación del CRM.
 */
export async function sendCrmWhatsApp(id: string, text: string): Promise<{ ok: boolean; error?: string; windowClosed?: boolean }> {
  if (!(await crmSessionOk())) return { ok: false, error: "Tu sesión venció. Vuelve a entrar al CRM." };
  if (!/^\d+$/.test(String(id))) return { ok: false, error: "El contacto no es válido." };
  const message = validateMessage(text);
  if (!message.ok || !message.value) return { ok: false, error: message.error };
  const body = message.value;
  if (!process.env.DATABASE_URL) return { ok: false, error: "No se pudo conectar con el CRM." };

  const sql = neon(process.env.DATABASE_URL);
  let sent = false;
  try {
    const rows = await sql`SELECT caller_phone, prospect_key FROM prospects WHERE id = ${id} LIMIT 1`;
    if (!rows[0]) return { ok: false, error: "No se encontró el contacto." };
    const key = String(rows[0].caller_phone || String(rows[0].prospect_key || "").replace(/^phone:/, "")).replace(/\D/g, "").slice(-10);
    if (key.length !== 10) return { ok: false, error: "Este contacto no tiene un teléfono válido." };

    // Última conversación de WhatsApp de este teléfono (puede estar guardada por número o por BSUID).
    const convs = await sql`
      SELECT conversation_key,
             (ARRAY_AGG(phone ORDER BY created_at DESC, id DESC))[1] AS identity,
             MAX(created_at) FILTER (WHERE role = 'user') AS last_user_at
      FROM whatsapp_messages
      WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '\\D', '', 'g'), 10) = ${key}
      GROUP BY conversation_key
      ORDER BY MAX(created_at) FILTER (WHERE role = 'user') DESC NULLS LAST, MAX(created_at) DESC
      LIMIT 1
    `;
    const conv = convs[0];
    const window = whatsappWindow(conv?.last_user_at ?? null);
    if (!window.open) return { ok: false, error: windowErrorMessage(window.reason), windowClosed: window.reason !== "sin_mensajes" };

    const recipient = recipientFromIdentity(conv.identity) ?? recipientFromIdentity(key.length === 10 ? `1${key}` : "");
    if (!recipient) return { ok: false, error: "No se pudo identificar el WhatsApp del cliente." };

    await sendWhatsAppText(recipient as WhatsAppRecipient, body);
    sent = true;
    await sql`
      INSERT INTO whatsapp_messages (conversation_key, phone, role, message)
      VALUES (${conv.conversation_key}, ${String(conv.identity)}, 'assistant', ${body})
    `;
    console.info("CRM_WHATSAPP_SENT", { prospectId: id });
    try { revalidatePath("/prospectos/simple"); } catch { /* el mensaje ya salió */ }
    return { ok: true };
  } catch (error) {
    console.error("CRM_WHATSAPP_SEND_FAILED", { sent, error: error instanceof Error ? error.message.slice(0, 200) : "error" });
    return {
      ok: false,
      error: sent
        ? "El mensaje salió, pero no se pudo guardar en el CRM. No lo envíes otra vez."
        : "WhatsApp no aceptó el mensaje. Intenta otra vez en un momento.",
    };
  }
}

type Conversation = { conversation_key: string; identity: string; last_user_at: string | null; last_user_text: string | null };

/** Prospecto + su última conversación de WhatsApp (por número o por BSUID). */
async function contactConversation(sql: NeonQueryFunction<false, false>, id: string) {
  const rows = await sql`SELECT caller_name, caller_phone, prospect_key, crm_stage, crm_notes FROM prospects WHERE id = ${id} LIMIT 1` as Array<Record<string, unknown>>;
  if (!rows[0]) return { error: "No se encontró el contacto." } as const;
  const p = rows[0];
  const key = String(p.caller_phone || String(p.prospect_key || "").replace(/^phone:/, "")).replace(/\D/g, "").slice(-10);
  if (key.length !== 10) return { error: "Este contacto no tiene un teléfono válido." } as const;
  const convs = await sql`
    SELECT conversation_key,
           (ARRAY_AGG(phone ORDER BY created_at DESC, id DESC))[1] AS identity,
           MAX(created_at) FILTER (WHERE role = 'user') AS last_user_at,
           (ARRAY_AGG(message ORDER BY created_at DESC, id DESC) FILTER (WHERE role = 'user'))[1] AS last_user_text
    FROM whatsapp_messages
    WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '\\D', '', 'g'), 10) = ${key}
    GROUP BY conversation_key
    -- Primero la conversación donde el cliente escribió (una campaña puede crear otra conversación solo con mensajes nuestros).
    ORDER BY MAX(created_at) FILTER (WHERE role = 'user') DESC NULLS LAST, MAX(created_at) DESC
    LIMIT 1
  ` as Conversation[];
  return { prospect: p, key, conv: convs[0] ?? null } as const;
}

/** Estado de la plantilla de seguimiento, para mostrarlo en el CRM. */
export async function getFollowupTemplateState(): Promise<{ ok: boolean; status: string | null; label: string; reason?: string | null; error?: string }> {
  if (!(await crmSessionOk())) return { ok: false, status: null, label: "", error: "Tu sesión venció. Vuelve a entrar al CRM." };
  const state = await followupTemplateState();
  return { ok: !state.error, status: state.status, label: state.error ? "No se pudo consultar" : `${templateStatusLabel(state.status)}${state.category === "MARKETING" ? " como marketing: WhatsApp puede no entregarla" : ""}`, reason: state.reason ?? state.error, error: state.error };
}

/** Envía la plantilla a revisión de Meta (solo si todavía no existe). No le escribe a nadie. */
export async function requestFollowupTemplateApproval(): Promise<{ ok: boolean; label?: string; error?: string }> {
  if (!(await crmSessionOk())) return { ok: false, error: "Tu sesión venció. Vuelve a entrar al CRM." };
  const current = await followupTemplateState();
  if (current.error) return { ok: false, error: current.error };
  if (current.status) return { ok: true, label: templateStatusLabel(current.status) };
  const res = await submitFollowupTemplate();
  if (!res.ok) { console.error("CRM_TEMPLATE_SUBMIT_FAILED", { error: res.error }); return { ok: false, error: res.error }; }
  console.info("CRM_TEMPLATE_SUBMITTED", { status: res.status });
  return { ok: true, label: templateStatusLabel(res.status) };
}

type TemplateCheck = { error: string; windowOpen?: boolean } | { error?: undefined; prospect: Record<string, unknown>; key: string; conv: Conversation; text: string };

/** Todas las reglas para poder enviarle la plantilla a un cliente. No envía nada. */
async function checkTemplate(sql: NeonQueryFunction<false, false>, id: string): Promise<TemplateCheck> {
  const found = await contactConversation(sql, id);
  if ("error" in found) return { error: found.error ?? "No se encontró el contacto." };
  const { prospect, key, conv } = found;
  if (!conv?.last_user_at) return { error: "Este cliente nunca le ha escrito al WhatsApp de la empresa. Solo se le puede escribir a quien ya nos escribió." };
  if (whatsappWindow(conv.last_user_at).open) return { windowOpen: true, error: "El cliente te escribió hace menos de 24 horas: usa el mensaje normal, que no tiene costo." };
  if (prospect.crm_stage === "Perdido") return { error: "Este cliente está marcado como Perdido. Cámbialo de estado si quieres escribirle." };
  if (isOptOutText(conv.last_user_text)) return { error: "El cliente pidió no recibir mensajes. No se envió nada." };
  try {
    const out = await sql`SELECT 1 FROM axiomos_commercial.whatsapp_manual_opt_outs WHERE phone_key = ${key} LIMIT 1`;
    if (out.length) return { error: "Este cliente está dado de baja de WhatsApp. No se envió nada." };
  } catch { /* sin tabla de bajas: seguir con las demás reglas */ }

  const state = await followupTemplateState();
  if (state.status !== "APPROVED") {
    console.warn("CRM_TEMPLATE_NOT_READY", { status: state.status, error: state.error ?? null });
    if (state.error) return { error: `No se pudo consultar la plantilla en WhatsApp (${state.error}).` };
    return { error: `La plantilla de seguimiento no está aprobada por Meta (estado: ${templateStatusLabel(state.status)}${state.reason ? `, motivo: ${state.reason}` : ""}). ${state.status ? "Hay que esperar la aprobación o corregirla." : "Envíala a revisión desde «Escribir desde la empresa»."}` };
  }

  const text = renderFollowupTemplate(contactDisplayName(prospect.caller_name, prospect.crm_notes));
  const recent = await sql`SELECT 1 FROM whatsapp_messages WHERE conversation_key = ${conv.conversation_key} AND role = 'assistant' AND message = ${text} AND created_at > NOW() - INTERVAL '24 hours' LIMIT 1`;
  if (recent.length) return { error: "Ya se le envió esta plantilla en las últimas 24 horas." };
  return { prospect, key, conv, text };
}

/**
 * Para enseñar ANTES de aprobar lo que de verdad le va a llegar al cliente.
 * Devuelve solo los contactos con más de 24 h sin escribir: el texto de la plantilla o por qué no se puede. No envía nada.
 */
export async function previewCrmTemplates(ids: string[]): Promise<Record<string, { text?: string; error?: string }>> {
  const out: Record<string, { text?: string; error?: string }> = {};
  if (!(await crmSessionOk()) || !process.env.DATABASE_URL) return out;
  const sql = neon(process.env.DATABASE_URL);
  for (const id of [...new Set(ids.map(String))].filter((x) => /^\d+$/.test(x)).slice(0, 20)) {
    try {
      const r = await checkTemplate(sql, id);
      if (r.error === undefined) out[id] = { text: r.text };
      else if (!r.windowOpen) out[id] = { error: r.error };
    } catch { /* sin respuesta: al enviar se vuelven a aplicar las reglas */ }
  }
  return out;
}

/**
 * Envía la plantilla aprobada al cliente cuando ya pasaron las 24 horas.
 * Solo a quien ya le escribió antes a la empresa, nunca a quien pidió no recibir mensajes,
 * y como máximo una vez cada 24 horas por cliente.
 */
export async function sendCrmTemplate(id: string): Promise<{ ok: boolean; error?: string }> {
  if (!(await crmSessionOk())) return { ok: false, error: "Tu sesión venció. Vuelve a entrar al CRM." };
  if (!/^\d+$/.test(String(id))) return { ok: false, error: "El contacto no es válido." };
  if (!process.env.DATABASE_URL) return { ok: false, error: "No se pudo conectar con el CRM." };
  const sql = neon(process.env.DATABASE_URL);
  let sent = false;
  try {
    const check = await checkTemplate(sql, id);
    if (check.error !== undefined) return { ok: false, error: check.error };
    const { prospect, key, conv, text } = check;

    const recipient = recipientFromIdentity(conv.identity) ?? recipientFromIdentity(`1${key}`);
    if (!recipient) return { ok: false, error: "No se pudo identificar el WhatsApp del cliente." };
    await sendFollowupTemplate(recipient as WhatsAppRecipient, templateName(contactDisplayName(prospect.caller_name, prospect.crm_notes)));
    sent = true;
    await sql`INSERT INTO whatsapp_messages (conversation_key, phone, role, message) VALUES (${conv.conversation_key}, ${String(conv.identity)}, 'assistant', ${text})`;
    console.info("CRM_TEMPLATE_SENT", { prospectId: id });
    try { revalidatePath("/prospectos/simple"); } catch { /* ya salió */ }
    return { ok: true };
  } catch (error) {
    console.error("CRM_TEMPLATE_SEND_FAILED", { sent, error: error instanceof Error ? error.message.slice(0, 200) : "error" });
    return { ok: false, error: sent ? "La plantilla salió, pero no se pudo guardar en el CRM. No la envíes otra vez." : (error instanceof Error ? error.message : "WhatsApp no aceptó la plantilla.") };
  }
}

/**
 * Más de 24 h: guarda el mensaje del dueño para enviarlo solo cuando el cliente conteste (se abre la ventana).
 * Reemplaza otro mensaje en espera del mismo cliente. No envía nada ahora.
 */
export async function queueCrmWhatsApp(id: string, text: string): Promise<{ ok: boolean; error?: string }> {
  if (!(await crmSessionOk())) return { ok: false, error: "Tu sesión venció. Vuelve a entrar al CRM." };
  if (!/^\d+$/.test(String(id))) return { ok: false, error: "El contacto no es válido." };
  const message = validateMessage(text);
  if (!message.ok || !message.value) return { ok: false, error: message.error };
  if (!process.env.DATABASE_URL) return { ok: false, error: "No se pudo conectar con el CRM." };
  const sql = neon(process.env.DATABASE_URL);
  try {
    const rows = await sql`SELECT caller_phone, prospect_key FROM prospects WHERE id = ${id} LIMIT 1`;
    const key = String(rows[0]?.caller_phone || rows[0]?.prospect_key || "").replace(/\D/g, "").slice(-10);
    if (key.length !== 10) return { ok: false, error: "Este contacto no tiene un WhatsApp válido." };
    await sql`UPDATE whatsapp_pending_messages SET canceled_at = NOW(), cancel_reason = 'reemplazado' WHERE phone_key = ${key} AND sent_at IS NULL AND canceled_at IS NULL`;
    await sql`INSERT INTO whatsapp_pending_messages (prospect_id, phone_key, message) VALUES (${id}, ${key}, ${message.value})`;
    await sql`UPDATE prospects SET crm_notes = CONCAT_WS(E'\n\n', crm_notes, ${`Nota del equipo: Mensaje en espera (sale cuando el cliente conteste): ${message.value}`}::text), updated_at = NOW() WHERE id = ${id}`;
    console.info("CRM_WHATSAPP_QUEUED", { prospectId: id });
    try { revalidatePath("/prospectos/simple"); } catch { /* guardado */ }
    return { ok: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    console.error("CRM_WHATSAPP_QUEUE_FAILED", { error: msg.slice(0, 200) });
    return { ok: false, error: /whatsapp_pending_messages/.test(msg) ? "Falta activar los mensajes en espera en la base de datos." : "No se pudo guardar el mensaje en espera." };
  }
}
