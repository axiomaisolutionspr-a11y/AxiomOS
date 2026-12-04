// Acceso a funciones que se cobran aparte (por ahora: "Hablar con Axira", la voz del CRM).
// Regla acordada (4-dic-2026): 30 días gratis desde el primer uso y luego $7.99 al mes (más IVU).
// El cobro lo hace Stripe; aquí solo se decide si la función está disponible y qué decirle al cliente.

export const VOICE_FEATURE = "voz_axira";
export const VOICE_TRIAL_DAYS = 30;
export const VOICE_PRICE_CENTS = 799;
/** AxiomAI usa su propio CRM sin pagarse a sí misma. */
export const VENDOR_TENANT = "axiomai";
const DAY = 86_400_000;
const GRACE_DAYS = 3; // si un pago falla, la función sigue unos días mientras Stripe reintenta

/**
 * @typedef {{ status?: string | null, trial_started_at?: string | Date | null, trial_ends_at?: string | Date | null, paid_until?: string | Date | null }} AccessRow
 * @typedef {{ state: "included" | "new" | "trial" | "active" | "past_due" | "expired", usable: boolean, daysLeft: number | null, endsAt: string | null }} AccessState
 */

/**
 * @param {AccessRow | null | undefined} row
 * @param {{ tenant?: string, now?: Date }} [opts]
 * @returns {AccessState}
 */
export function accessState(row, opts = {}) {
  const now = (opts.now ?? new Date()).getTime();
  if ((opts.tenant ?? VENDOR_TENANT) === VENDOR_TENANT) return { state: "included", usable: true, daysLeft: null, endsAt: null };
  if (!row) return { state: "new", usable: true, daysLeft: VOICE_TRIAL_DAYS, endsAt: null };
  const ms = (v) => (v ? new Date(v).getTime() : NaN);
  const paid = ms(row.paid_until);
  if (row.status === "active" && Number.isFinite(paid)) {
    if (now <= paid) return { state: "active", usable: true, daysLeft: Math.ceil((paid - now) / DAY), endsAt: new Date(paid).toISOString() };
    if (now <= paid + GRACE_DAYS * DAY) return { state: "past_due", usable: true, daysLeft: 0, endsAt: new Date(paid).toISOString() };
  }
  if (row.status === "past_due" && Number.isFinite(paid) && now <= paid + GRACE_DAYS * DAY) return { state: "past_due", usable: true, daysLeft: 0, endsAt: new Date(paid).toISOString() };
  const trialEnd = ms(row.trial_ends_at);
  if (Number.isFinite(trialEnd) && now < trialEnd && row.status !== "canceled") {
    return { state: "trial", usable: true, daysLeft: Math.max(1, Math.ceil((trialEnd - now) / DAY)), endsAt: new Date(trialEnd).toISOString() };
  }
  return { state: "expired", usable: false, daysLeft: 0, endsAt: Number.isFinite(trialEnd) ? new Date(trialEnd).toISOString() : null };
}

/** Fecha de fin de la prueba si empieza ahora. */
export function trialEndsAt(now = new Date()) {
  return new Date(now.getTime() + VOICE_TRIAL_DAYS * DAY);
}

/** Texto corto para el botón y el panel. */
export function accessLabel(s, lang = "es") {
  const price = `$${(VOICE_PRICE_CENTS / 100).toFixed(2)}`;
  if (lang === "en") {
    if (s.state === "new") return `Free for ${VOICE_TRIAL_DAYS} days`;
    if (s.state === "trial") return `Free trial · ${s.daysLeft} day${s.daysLeft === 1 ? "" : "s"} left`;
    if (s.state === "past_due") return "Payment pending";
    if (s.state === "expired") return `Trial ended · renew for ${price}/month`;
    return "";
  }
  if (s.state === "new") return `Gratis por ${VOICE_TRIAL_DAYS} días`;
  if (s.state === "trial") return `Prueba gratis · ${s.daysLeft === 1 ? "queda 1 día" : `quedan ${s.daysLeft} días`}`;
  if (s.state === "past_due") return "Pago pendiente";
  if (s.state === "expired") return `Terminó la prueba · renueva por ${price}/mes`;
  return "";
}

/**
 * Firma de webhooks de Stripe: encabezado "t=...,v1=..." con HMAC-SHA256 de `${t}.${body}`.
 * Se pasa la función HMAC para no depender de node:crypto aquí (se puede probar sin red).
 * @param {string} header @param {string} body @param {(payload: string) => string} hmacHex @param {number} [nowSec] @param {number} [toleranceSec]
 */
export function stripeSignatureOk(header, body, hmacHex, nowSec = Math.floor(Date.now() / 1000), toleranceSec = 300) {
  const parts = Object.fromEntries(String(header || "").split(",").map((p) => p.split("=")).filter((p) => p.length === 2).map(([k, v]) => [k.trim(), v.trim()]));
  const sigs = String(header || "").split(",").filter((p) => p.trim().startsWith("v1=")).map((p) => p.trim().slice(3));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || !sigs.length || Math.abs(nowSec - t) > toleranceSec) return false;
  const expected = hmacHex(`${t}.${body}`);
  return sigs.some((s) => s.length === expected.length && timingSafe(s, expected));
}
function timingSafe(a, b) {
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
