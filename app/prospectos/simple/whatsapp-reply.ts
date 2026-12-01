"use server";

import { cookies } from "next/headers";
import { createHash, timingSafeEqual } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { revalidatePath } from "next/cache";
import { sendWhatsAppText, type WhatsAppRecipient } from "../../lib/whatsapp-send";
import { recipientFromIdentity } from "../../lib/axira-followups.mjs";
import { validateMessage, whatsappWindow, windowErrorMessage } from "../../lib/crm-outreach.mjs";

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
export async function sendCrmWhatsApp(id: string, text: string): Promise<{ ok: boolean; error?: string }> {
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
      ORDER BY MAX(created_at) DESC
      LIMIT 1
    `;
    const conv = convs[0];
    const window = whatsappWindow(conv?.last_user_at ?? null);
    if (!window.open) return { ok: false, error: windowErrorMessage(window.reason) };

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
