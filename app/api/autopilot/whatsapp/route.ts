import { after } from "next/server";
import { verifyTelnyxWebhook } from "../../../lib/telnyx-webhook-auth.mjs";
import { neonCatalogDb } from "../../../lib/axira-catalog-store.js";
import { commercialOfferWriterDatabase } from "../../../lib/commercial-identity";
import { autopilotWhatsAppReply, AUTOPILOT_LINE } from "../../../lib/autopilot-whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// WhatsApp de texto de la línea del Autopilot (787-454-8757) vía Telnyx. Solo en Preview (proyecto QA).
// Verifica la firma Ed25519 de Telnyx, guarda en la base de QA y Axira contesta (perfil de demostración).
// Nunca toca el CRM actual, Dualhook ni el número principal de AxiomAI.
const reply = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const digits = (p: unknown) => String(p ?? "").replace(/\D/g, "");

export async function GET() {
  console.log("AUTOPILOT_WA_GET");
  if (process.env.VERCEL_ENV !== "preview") return new Response(null, { status: 404 });
  return reply(200, { ok: true, service: "AxiomOS Autopilot WhatsApp", ready: Boolean(commercialOfferWriterDatabase()),
    autoreply: process.env.AUTOPILOT_WA_AUTOREPLY === "true" });
}

export async function POST(request: Request) {
  console.log("AUTOPILOT_WA_POST", JSON.stringify({ env: process.env.VERCEL_ENV, signed: request.headers.has("telnyx-signature-ed25519"), ua: (request.headers.get("user-agent") ?? "").slice(0, 40) }));
  if (process.env.VERCEL_ENV !== "preview") return new Response(null, { status: 404 });
  const publicKey = process.env.TELNYX_WEBHOOK_PUBLIC_KEY_QA;
  const writer = neonCatalogDb(commercialOfferWriterDatabase());
  if (!publicKey || !writer) return reply(503, { ok: false, reason: "not_configured" });

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > 262144) return new Response(null, { status: 413 });
  let body: string;
  try { body = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new Response(null, { status: 400 }); }
  if (!verifyTelnyxWebhook(body, request.headers, publicKey)) {
    console.warn("AUTOPILOT_WA_REJECTED", { signed: request.headers.has("telnyx-signature-ed25519") });
    return reply(401, { ok: false });
  }

  let event: { data?: { event_type?: string; payload?: Record<string, unknown> } };
  try { event = JSON.parse(body); } catch { return reply(400, { ok: false }); }
  const eventType = event.data?.event_type ?? "";
  const p = event.data?.payload;
  console.log("AUTOPILOT_WA_EVENT", JSON.stringify({ eventType, type: p?.type, to: JSON.stringify(p?.to ?? "").replace(/\d(?=\d{4})/g, "*").slice(0, 80) }));
  if (eventType !== "message.received" || !p) return reply(200, { skipped: eventType || "no_type" });
  // Solo WhatsApp: un SMS que llegue por el mismo perfil no se contesta por WhatsApp.
  if (typeof p.type === "string" && /^(sms|mms)$/i.test(p.type)) return reply(200, { skipped: "sms" });

  const from = p.from as { phone_number?: string } | string | undefined;
  const customer = typeof from === "string" ? from : from?.phone_number ?? "";
  const toRaw = p.to as unknown;
  const ours = typeof toRaw === "string" ? toRaw : Array.isArray(toRaw) ? (toRaw[0] as { phone_number?: string })?.phone_number ?? "" : "";
  // Solo la línea del Autopilot. Cualquier otro número (de AxiomAI o de clientes) se ignora.
  if (digits(ours).slice(-10) !== AUTOPILOT_LINE.slice(-10) || !digits(customer)) return reply(200, { skipped: "other_number" });

  const waBody = p.body as { text?: { body?: string } } | undefined;
  const text = typeof p.text === "string" ? p.text : typeof waBody?.text?.body === "string" ? waBody.text.body : "";
  const externalId = typeof p.id === "string" ? p.id : null;

  const saved = await writer.run(
    `INSERT INTO axiomos_commercial.autopilot_whatsapp_messages (external_id, our_number, phone, direction, body, handled_by)
     VALUES ($1, $2, $3, 'inbound', $4, null) ON CONFLICT (external_id) DO NOTHING RETURNING id`,
    [externalId, digits(ours), digits(customer), text.slice(0, 4000)]) as unknown as Array<{ id: number }>;
  if (!saved.length) return reply(200, { duplicate: true });

  if (text.trim()) {
    after(async () => {
      try { console.log("AUTOPILOT_WA_REPLY", JSON.stringify(await autopilotWhatsAppReply(() => neonCatalogDb(commercialOfferWriterDatabase()), digits(customer), text))); }
      catch (e) { console.error("AUTOPILOT_WA_REPLY_FAILED", e instanceof Error ? e.message : "unknown"); }
    });
  }
  return reply(200, { ok: true });
}
