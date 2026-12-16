import "server-only";
import { APPOINTMENT_TEMPLATE, FOLLOWUP_TEMPLATE } from "./crm-outreach.mjs";

type TemplateDef = { name: string; language: string; category: string; body: string; example: string[] };
import type { WhatsAppRecipient } from "./whatsapp-send";

const API = "https://api.dualhook.com/v25.0";

function config() {
  const apiKey = process.env.DUALHOOK_API_KEY;
  const wabaId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  return apiKey && wabaId && phoneNumberId ? { apiKey, wabaId, phoneNumberId } : null;
}

function providerMessage(body: unknown, status: number) {
  const e = (body as { error?: { code?: number; message?: string; error_user_msg?: string; error_data?: { details?: string } } })?.error;
  if (!e) return `Respuesta ${status} del proveedor.`;
  return `${e.code ? `Meta #${e.code}: ` : ""}${e.error_user_msg || e.error_data?.details || e.message || status}`.slice(0, 300);
}

/** Estado de una plantilla en la cuenta de WhatsApp de la empresa. */
export async function templateState(t: TemplateDef): Promise<{ configured: boolean; status: string | null; category: string | null; reason: string | null; error?: string }> {
  const c = config();
  if (!c) return { configured: false, status: null, category: null, reason: null, error: "Falta la configuración de WhatsApp." };
  const url = new URL(`${API}/${encodeURIComponent(c.wabaId)}/message_templates`);
  url.searchParams.set("fields", "name,language,status,category,rejected_reason");
  url.searchParams.set("name", t.name);
  url.searchParams.set("limit", "10");
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${c.apiKey}` }, cache: "no-store", signal: AbortSignal.timeout(10000) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { configured: true, status: null, category: null, reason: null, error: providerMessage(body, res.status) };
    const found = (body as { data?: Array<{ name?: string; language?: string; status?: string; category?: string; rejected_reason?: string }> }).data
      ?.find((x) => x.name === t.name && x.language === t.language);
    return { configured: true, status: found?.status ?? null, category: found?.category ?? null, reason: found?.rejected_reason && found.rejected_reason !== "NONE" ? found.rejected_reason : null };
  } catch {
    return { configured: true, status: null, category: null, reason: null, error: "No se pudo consultar a WhatsApp." };
  }
}

/** Envía una plantilla a revisión de Meta. No le escribe a nadie. */
export async function submitTemplate(t: TemplateDef): Promise<{ ok: boolean; status?: string; error?: string }> {
  const c = config();
  if (!c) return { ok: false, error: "Falta la configuración de WhatsApp." };
  const res = await fetch(`${API}/${encodeURIComponent(c.wabaId)}/message_templates`, {
    method: "POST",
    headers: { Authorization: `Bearer ${c.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name: t.name, language: t.language, category: t.category,
      components: [{ type: "BODY", text: t.body, example: { body_text: [t.example] } }] }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, error: providerMessage(body, res.status) };
  return { ok: true, status: (body as { status?: string }).status || "PENDING" };
}

/** Envía una plantilla aprobada a un cliente con sus valores ({{1}}, {{2}}…). */
export async function sendTemplate(t: TemplateDef, recipient: WhatsAppRecipient, params: string[]): Promise<string | null> {
  const c = config();
  if (!c) throw new Error("Falta la configuración de WhatsApp.");
  const res = await fetch(`${API}/${c.phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${c.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      ...(recipient.kind === "phone" ? { to: recipient.value.replace(/\D/g, "") } : { recipient: recipient.value }),
      type: "template",
      template: { name: t.name, language: { code: t.language }, components: [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }] },
    }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(providerMessage(body, res.status));
  return (body as { messages?: Array<{ id?: string }> }).messages?.[0]?.id ?? null;
}

/** Estado de la plantilla de seguimiento en la cuenta de WhatsApp de la empresa. */
export const followupTemplateState = () => templateState(FOLLOWUP_TEMPLATE);
/** Envía la plantilla de seguimiento a revisión de Meta. No envía mensajes a nadie. */
export const submitFollowupTemplate = () => submitTemplate(FOLLOWUP_TEMPLATE);
/** Envía la plantilla de seguimiento aprobada a un cliente. */
export const sendFollowupTemplate = (recipient: WhatsAppRecipient, firstName: string) => sendTemplate(FOLLOWUP_TEMPLATE, recipient, [firstName]);

export const appointmentTemplateState = () => templateState(APPOINTMENT_TEMPLATE);
export const submitAppointmentTemplate = () => submitTemplate(APPOINTMENT_TEMPLATE);
export const sendAppointmentTemplate = (recipient: WhatsAppRecipient, params: string[]) => sendTemplate(APPOINTMENT_TEMPLATE, recipient, params);
