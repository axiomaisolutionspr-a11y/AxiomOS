// Firma de los eventos que manda el puente local (junto a las cámaras) al CRM.
// HMAC-SHA256 sobre `${timestamp}.${cuerpo}` con SECURITY_BRIDGE_SECRET. Ventana de 5 minutos.
import { createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATURE_HEADER = "x-axiomai-signature";
export const TIMESTAMP_HEADER = "x-axiomai-timestamp";

export function signBridge(secret, timestamp, rawBody) {
  return "v1=" + createHmac("sha256", String(secret)).update(`${timestamp}.${rawBody}`).digest("hex");
}

/** true solo si la firma es correcta y reciente. */
export function verifyBridge({ rawBody, signature, timestamp, secret, nowSeconds = Math.floor(Date.now() / 1000), toleranceSeconds = 300 }) {
  if (!secret || String(secret).length < 24) return false; // sin secreto o muy corto: se rechaza
  if (!signature || !/^\d{9,11}$/.test(String(timestamp || ""))) return false;
  if (Math.abs(nowSeconds - Number(timestamp)) > toleranceSeconds) return false;
  const expected = Buffer.from(signBridge(secret, timestamp, rawBody));
  const given = Buffer.from(String(signature));
  return given.length === expected.length && timingSafeEqual(given, expected);
}
