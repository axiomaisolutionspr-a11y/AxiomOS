import "server-only";
import { FOLLOWUP_TEMPLATE } from "./crm-outreach.mjs";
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

/** Estado de la plantilla de seguimiento en la cuenta de WhatsApp de la empresa. */
export async function followupTemplateState(): Promise<{ configured: boolean; status: string | null; category: string | null; reason: string | null; error?: string }> {
  const c = config();
  if (!c) return { configured: false, status: null, category: null, reason: null, error: "Falta la configuración de WhatsApp." };
  const url = new URL(`${API}/${encodeURIComponent(c.wabaId)}/message_templates`);
  url.searchParams.set("fields", "name,language,status,category,rejected_reason");
  url.searchParams.set("name", FOLLOWUP_TEMPLATE.name);
  url.searchParams.set("limit", "10");
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${c.apiKey}` }, cache: "no-store", signal: AbortSignal.timeout(10000) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { configured: true, status: null, category: null, reason: null, error: providerMessage(body, res.status) };
    const t = (body as { data?: Array<{ name?: string; language?: string; status?: string; category?: string; rejected_reason?: string }> }).data
      ?.find((x) => x.name === FOLLOWUP_TEMPLATE.name && x.language === FOLLOWUP_TEMPLATE.language);
    return { configured: true, status: t?.status ?? null, category: t?.category ?? null, reason: t?.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : null };
  } catch {
    return { configured: true, status: null, category: null, reason: null, error: "No se pudo consultar a WhatsApp." };
  }
}

/** Envía la plantilla a revisión de Meta. No envía mensajes a nadie. */
export async function submitFollowupTemplate(): Promise<{ ok: boolean; status?: string; error?: string }> {
  const c = config();
  if (!c) return { ok: false, error: "Falta la configuración de WhatsApp." };
  const res = await fetch(`${API}/${encodeURIComponent(c.wabaId)}/message_templates`, {
    method: "POST",
    headers: { Authorization: `Bearer ${c.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      name: FOLLOWUP_TEMPLATE.name,
      language: FOLLOWUP_TEMPLATE.language,
      category: FOLLOWUP_TEMPLATE.category,
      components: [{ type: "BODY", text: FOLLOWUP_TEMPLATE.body, example: { body_text: [FOLLOWUP_TEMPLATE.example] } }],
    }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, error: providerMessage(body, res.status) };
  return { ok: true, status: (body as { status?: string }).status || "PENDING" };
}

/** Envía la plantilla aprobada a un cliente. */
export async function sendFollowupTemplate(recipient: WhatsAppRecipient, firstName: string): Promise<string | null> {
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
      template: {
        name: FOLLOWUP_TEMPLATE.name,
        language: { code: FOLLOWUP_TEMPLATE.language },
        components: [{ type: "body", parameters: [{ type: "text", text: firstName }] }],
      },
    }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(providerMessage(body, res.status));
  return (body as { messages?: Array<{ id?: string }> }).messages?.[0]?.id ?? null;
}
