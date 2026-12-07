// Guardia de envíos reales (SMS, llamadas) y utilidades de seguridad compartidas.
// Las versiones Preview de Vercel usan la MISMA base de datos que producción,
// así que por defecto nunca deben contactar a clientes reales.
import { createHash, createPublicKey, timingSafeEqual, verify } from "node:crypto";

/** true si este despliegue puede enviar SMS / iniciar llamadas de verdad. */
export function realSendsAllowed(env = process.env) {
  if (env.VERCEL_ENV !== "preview") return true; // producción o local
  return env.AXIOMOS_PREVIEW_ALLOW_SENDS === "true"; // excepción explícita para pruebas controladas
}

export const PREVIEW_BLOCK_MESSAGE = "Versión de prueba (Preview): no se contacta a clientes reales. Usa producción.";

/** Compara dos textos en tiempo constante (sin filtrar longitud por tiempo). */
export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb) && a.length === b.length;
}

/**
 * Autorización de crons. Con CRON_SECRET: compara en tiempo constante.
 * Sin CRON_SECRET: en producción falla CERRADO; en Preview/local se permite (ahí los crons simulan).
 */
export function cronAuthorized(authorizationHeader, env = process.env) {
  const cronSecret = env.CRON_SECRET;
  // Sin secreto solo se permite fuera de Vercel (local): Preview comparte la base de producción.
  if (!cronSecret) return !env.VERCEL_ENV;
  return safeEqual(String(authorizationHeader || ""), `Bearer ${cronSecret}`);
}

/** Ruta interna segura para redirigir después de OAuth (evita //evil.com y /\evil.com). */
export function safeReturnPath(value, fallback = "/conectar/meta") {
  const v = String(value || "");
  if (!v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\") || /[\r\n\t]/.test(v)) return fallback;
  return v;
}

// Prefijo DER (SPKI) de una llave pública Ed25519 cruda de 32 bytes.
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

/**
 * Verifica la firma de un webhook de Telnyx.
 * Telnyx firma `${timestamp}|${cuerpo crudo}` con Ed25519; manda `telnyx-signature-ed25519` (base64)
 * y `telnyx-timestamp` (segundos). `publicKeyB64` es la llave pública del portal de Telnyx (base64).
 * Devuelve { valid, reason }.
 */
export function verifyTelnyxSignature({ rawBody, signature, timestamp, publicKeyB64, nowSeconds = Math.floor(Date.now() / 1000), toleranceSeconds = 300 }) {
  if (!publicKeyB64) return { valid: false, reason: "public_key_not_configured" };
  if (!signature || !timestamp) return { valid: false, reason: "missing_headers" };
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > toleranceSeconds) return { valid: false, reason: "stale_timestamp" };
  try {
    const raw = Buffer.from(publicKeyB64, "base64");
    if (raw.length !== 32) return { valid: false, reason: "bad_public_key" };
    const key = createPublicKey({ key: Buffer.concat([ED25519_SPKI_PREFIX, raw]), format: "der", type: "spki" });
    const ok = verify(null, Buffer.from(`${timestamp}|${rawBody}`), key, Buffer.from(signature, "base64"));
    return ok ? { valid: true, reason: "ok" } : { valid: false, reason: "signature_mismatch" };
  } catch {
    return { valid: false, reason: "verify_error" };
  }
}

/**
 * Decide si un POST al webhook de WhatsApp es auténtico.
 * - Firma de Meta válida → sí.
 * - Si existe WHATSAPP_WEBHOOK_TOKEN: exige ese token en `?token=` o en la cabecera
 *   `x-axiomos-webhook-token` (Dualhook no reenvía una firma de Meta válida).
 * - Sin token configurado: comportamiento anterior (solo se rechaza si
 *   AXIOMOS_WHATSAPP_SIGNATURE_ENFORCE=true). Así publicar este cambio no corta a Axira.
 * Devuelve { accept, reason }.
 */
export function whatsappWebhookDecision({ signatureValid, tokenFromQuery, tokenFromHeader, env = process.env }) {
  if (signatureValid) return { accept: true, reason: "meta_signature" };
  const expected = env.WHATSAPP_WEBHOOK_TOKEN;
  if (expected) {
    const ok = safeEqual(String(tokenFromQuery || ""), expected) || safeEqual(String(tokenFromHeader || ""), expected);
    return ok ? { accept: true, reason: "webhook_token" } : { accept: false, reason: "bad_or_missing_token" };
  }
  if (env.AXIOMOS_WHATSAPP_SIGNATURE_ENFORCE === "true") return { accept: false, reason: "signature_enforced" };
  return { accept: true, reason: "shadow_unverified" };
}
