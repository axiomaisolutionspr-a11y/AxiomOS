// Webhook de Stripe para las suscripciones de AxiomAI (por ahora "Hablar con Axira").
// Verifica la firma con STRIPE_WEBHOOK_SECRET sobre el cuerpo crudo y no aplica dos veces el mismo evento.
import { createHmac } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { stripeSignatureOk, VOICE_FEATURE } from "../../../lib/feature-access.mjs";

export const runtime = "nodejs";

type StripeEvent = { id: string; type: string; data: { object: Record<string, unknown> } };
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Estado sin datos: sirve para comprobar que la ruta está publicada y configurada. */
export async function GET() {
  return Response.json({ ok: true, service: "AxiomAI Stripe Webhook", configured: Boolean(process.env.STRIPE_WEBHOOK_SECRET && process.env.DATABASE_URL), status: "ready" });
}

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !process.env.DATABASE_URL) { console.error("STRIPE_WEBHOOK_NOT_CONFIGURED"); return Response.json({ ok: false, error: "not_configured" }, { status: 503 }); }
  const body = await request.text();
  const ok = stripeSignatureOk(request.headers.get("stripe-signature") ?? "", body, (p) => createHmac("sha256", secret).update(p).digest("hex"));
  if (!ok) { console.warn("STRIPE_WEBHOOK_BAD_SIGNATURE", { hasHeader: Boolean(request.headers.get("stripe-signature")) }); return Response.json({ ok: false, error: "bad_signature" }, { status: 400 }); }

  let event: StripeEvent;
  try { event = JSON.parse(body); } catch { return Response.json({ ok: false, error: "bad_json" }, { status: 400 }); }
  const sql = neon(process.env.DATABASE_URL);
  const first = await sql`INSERT INTO axiomos_commercial.stripe_events (id, type) VALUES (${event.id}, ${event.type}) ON CONFLICT (id) DO NOTHING RETURNING id`;
  if (!first.length) return Response.json({ ok: true, duplicate: true });

  const o = event.data.object;
  try {
    if (event.type === "checkout.session.completed") {
      const meta = (o.metadata ?? {}) as Record<string, string>;
      const tenant = str(meta.tenant) || str(o.client_reference_id);
      if (meta.feature === VOICE_FEATURE && tenant) {
        // Activo de inmediato; la fecha exacta del período llega con invoice.paid.
        await sql`INSERT INTO axiomos_commercial.feature_access (tenant_id, feature, status, trial_ends_at, paid_until, stripe_customer_id, stripe_subscription_id)
          VALUES (${tenant}, ${VOICE_FEATURE}, 'active', NOW(), NOW() + INTERVAL '31 days', ${str(o.customer) || null}, ${str(o.subscription) || null})
          ON CONFLICT (tenant_id, feature) DO UPDATE SET status='active', paid_until=GREATEST(COALESCE(feature_access.paid_until, NOW()), NOW() + INTERVAL '31 days'),
            stripe_customer_id=EXCLUDED.stripe_customer_id, stripe_subscription_id=EXCLUDED.stripe_subscription_id, updated_at=NOW()`;
      }
    } else if (event.type === "invoice.paid") {
      const sub = str(o.subscription) || str((o.parent as { subscription_details?: { subscription?: string } } | undefined)?.subscription_details?.subscription);
      const lines = ((o.lines as { data?: { period?: { end?: number } }[] } | undefined)?.data) ?? [];
      const end = Math.max(0, ...lines.map((l) => Number(l.period?.end ?? 0)));
      if (sub && end) await sql`UPDATE axiomos_commercial.feature_access SET status='active', paid_until=to_timestamp(${end}), updated_at=NOW() WHERE stripe_subscription_id=${sub}`;
    } else if (event.type === "invoice.payment_failed") {
      const sub = str(o.subscription);
      if (sub) await sql`UPDATE axiomos_commercial.feature_access SET status='past_due', updated_at=NOW() WHERE stripe_subscription_id=${sub}`;
    } else if (event.type === "customer.subscription.deleted") {
      const sub = str(o.id);
      if (sub) await sql`UPDATE axiomos_commercial.feature_access SET status='canceled', updated_at=NOW() WHERE stripe_subscription_id=${sub}`;
    }
  } catch (error) {
    console.error("STRIPE_WEBHOOK_FAILED", { type: event.type, error: error instanceof Error ? error.message : String(error) });
    await sql`DELETE FROM axiomos_commercial.stripe_events WHERE id=${event.id}`; // que Stripe lo reintente
    return Response.json({ ok: false }, { status: 500 });
  }
  console.info("STRIPE_WEBHOOK_OK", { type: event.type });
  return Response.json({ ok: true });
}
