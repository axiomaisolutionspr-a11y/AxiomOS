import { verifyTelnyxWebhook } from "../../../lib/telnyx-webhook-auth.mjs";
import { logDelivery, parseInsight, saveCall } from "../../../lib/autopilot-calls.mjs";
import { neonCatalogDb } from "../../../lib/axira-catalog-store.js";
import { commercialOfferWriterDatabase } from "../../../lib/commercial-identity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Recibe el resumen de cada llamada de la línea del Autopilot (787-454-8757) que envía Telnyx.
// Solo en Preview (proyecto QA). Verifica la firma Ed25519 de Telnyx y guarda solo en la base de QA.
// Nunca escribe en call_leads ni en la base del CRM actual.
const reply = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  if (process.env.VERCEL_ENV !== "preview") return new Response(null, { status: 404 });
  return reply(200, { ok: true, service: "AxiomOS Autopilot calls", ready: Boolean(commercialOfferWriterDatabase()) });
}

export async function POST(request: Request) {
  if (process.env.VERCEL_ENV !== "preview") return new Response(null, { status: 404 });
  const publicKey = process.env.TELNYX_WEBHOOK_PUBLIC_KEY_QA;
  const writer = neonCatalogDb(commercialOfferWriterDatabase());
  if (!publicKey || !writer) return reply(503, { ok: false, reason: "not_configured" });

  if (Number(request.headers.get("content-length") || 0) > 262144) return new Response(null, { status: 413 });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > 262144) return new Response(null, { status: 413 });
  let body: string;
  try { body = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new Response(null, { status: 400 }); }

  const signed = request.headers.has("telnyx-signature-ed25519");
  let webhook: { event_type?: unknown } | null = null;
  try { webhook = JSON.parse(body); } catch { webhook = null; }
  const eventType = typeof webhook?.event_type === "string" ? webhook.event_type : null;
  if (!verifyTelnyxWebhook(body, request.headers, publicKey)) {
    console.warn("AUTOPILOT_CALL_REJECTED", { reason: "signature", signed });
    await logDelivery(writer, signed ? "bad_signature" : "unsigned", signed, eventType);
    return reply(401, { ok: false });
  }
  if (!webhook) { await logDelivery(writer, "bad_json", signed, null); return new Response(null, { status: 400 }); }

  const parsed = parseInsight(webhook);
  if (!parsed.ok) {
    console.info("AUTOPILOT_CALL_IGNORED", { reason: parsed.reason });
    await logDelivery(writer, `ignored_${parsed.reason}`, signed, eventType);
    return reply(200, { ok: true, saved: false, reason: parsed.reason });
  }
  try {
    const result = await saveCall(writer, parsed.record);
    console.info("AUTOPILOT_CALL_STORED", { result });
    await logDelivery(writer, result, signed, eventType);
    return reply(200, { ok: true, saved: result === "saved" });
  } catch (cause) {
    console.error("AUTOPILOT_CALL_STORE_FAILED", (cause as { code?: string })?.code ?? "unknown");
    await logDelivery(writer, "store_failed", signed, eventType);
    return reply(500, { ok: false });
  }
}
