"use server";
// Prueba gratis y renovación de "Hablar con Axira" desde el mismo CRM.
import { cookies, headers } from "next/headers";
import { createHash, timingSafeEqual } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { VOICE_FEATURE } from "../../lib/feature-access.mjs";
import { beginVoiceTrial, crmTenant } from "../../lib/voice-access-store.mjs";

async function authorized() {
  const pin = process.env.AXIOMOS_CRM_ACCESS_PIN;
  const cookie = (await cookies()).get("axiomos_crm_session")?.value;
  if (!pin || !cookie) return false;
  const expected = createHash("sha256").update(`axiomos-crm:${pin}`).digest("hex");
  return cookie.length === expected.length && timingSafeEqual(Buffer.from(cookie), Buffer.from(expected));
}

/** La primera vez que se abre la voz empieza la prueba de 30 días. */
export async function startVoiceTrial() {
  if (!(await authorized()) || !process.env.DATABASE_URL) return null;
  try { return await beginVoiceTrial(neon(process.env.DATABASE_URL)); } catch { return null; }
}

/** Abre el pago seguro de Stripe (suscripción mensual). El cliente escribe su tarjeta en Stripe, nunca en el CRM. */
export async function startVoiceCheckout(): Promise<{ url?: string; error?: string }> {
  if (!(await authorized())) return { error: "Tu sesión venció. Vuelve a entrar al CRM." };
  const key = process.env.STRIPE_SECRET_KEY, price = process.env.STRIPE_PRICE_VOZ_AXIRA;
  if (!key || !price) return { error: "El cobro en línea todavía no está conectado. Escríbenos a contacto@axiomaisolutions.org y te lo activamos." };
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "axiomaisolutions.org";
  const back = `https://${host}/prospectos/simple`;
  const tenant = crmTenant();
  const form = new URLSearchParams({
    mode: "subscription", "line_items[0][price]": price, "line_items[0][quantity]": "1",
    success_url: `${back}?voz=activada`, cancel_url: `${back}?voz=cancelado`, client_reference_id: tenant, locale: "es",
    "metadata[feature]": VOICE_FEATURE, "metadata[tenant]": tenant,
    "subscription_data[metadata][feature]": VOICE_FEATURE, "subscription_data[metadata][tenant]": tenant,
  });
  if (process.env.STRIPE_TAX_RATE_IVU) form.set("line_items[0][tax_rates][0]", process.env.STRIPE_TAX_RATE_IVU);
  try {
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" }, body: form,
    });
    const data = await res.json() as { url?: string; error?: { message?: string } };
    if (!res.ok || !data.url) { console.error("STRIPE_CHECKOUT_FAILED", { status: res.status, message: data.error?.message }); return { error: "No se pudo abrir el pago. Intenta otra vez en unos minutos." }; }
    return { url: data.url };
  } catch {
    return { error: "No se pudo conectar con el sistema de pago." };
  }
}
