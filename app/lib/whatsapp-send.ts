// Envío de un texto por WhatsApp (Dualhook → Meta Cloud API), para procesos
// automáticos como el seguimiento de Axira. Misma llamada que usa el webhook
// de WhatsApp; se mantiene aparte para no tocar el código que ya contesta.

export type WhatsAppRecipient =
  | { kind: "phone"; value: string }
  | { kind: "bsuid"; value: string };

export async function sendWhatsAppText(recipient: WhatsAppRecipient, text: string) {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const apiKey = process.env.DUALHOOK_API_KEY;
  if (!phoneNumberId) throw new Error("WHATSAPP_PHONE_NUMBER_ID is not configured");
  if (!apiKey) throw new Error("DUALHOOK_API_KEY is not configured");

  const destination = recipient.kind === "phone" ? recipient.value.replace(/\D/g, "") : recipient.value.trim();
  if (!destination) throw new Error("WhatsApp recipient identifier is empty");

  const response = await fetch(`https://api.dualhook.com/v25.0/${phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      ...(recipient.kind === "phone" ? { to: destination } : { recipient: destination }),
      type: "text",
      text: { preview_url: false, body: text },
    }),
    signal: AbortSignal.timeout(15000),
  });

  const body = await response.text();
  if (!response.ok) {
    let detail = body.slice(0, 300);
    try {
      const parsed = JSON.parse(body) as { error?: { code?: number; message?: string; error_data?: { details?: string } } };
      const e = parsed.error;
      if (e) detail = `${e.code ? `Meta #${e.code}: ` : ""}${e.error_data?.details || e.message || detail}`;
    } catch { /* cuerpo no JSON */ }
    throw new Error(`Dualhook ${response.status}: ${detail}`);
  }
  return body;
}
