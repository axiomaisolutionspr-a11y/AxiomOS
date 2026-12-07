import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { realSendsAllowed, safeEqual, cronAuthorized, safeReturnPath, verifyTelnyxSignature, whatsappWebhookDecision } from "../app/lib/send-guard.mjs";

test("Preview no envía SMS ni llamadas reales, salvo excepción explícita", () => {
  assert.equal(realSendsAllowed({ VERCEL_ENV: "production" }), true);
  assert.equal(realSendsAllowed({}), true); // local
  assert.equal(realSendsAllowed({ VERCEL_ENV: "preview" }), false);
  assert.equal(realSendsAllowed({ VERCEL_ENV: "preview", AXIOMOS_PREVIEW_ALLOW_SENDS: "true" }), true);
  assert.equal(realSendsAllowed({ VERCEL_ENV: "preview", AXIOMOS_PREVIEW_ALLOW_SENDS: "1" }), false);
});

test("comparación de secretos", () => {
  assert.equal(safeEqual("abc", "abc"), true);
  assert.equal(safeEqual("abc", "abd"), false);
  assert.equal(safeEqual("abc", "abcd"), false);
  assert.equal(safeEqual(undefined, "abc"), false);
});

test("crons: con secreto exige Bearer exacto; sin secreto solo se permite en local (Preview comparte la base)", () => {
  assert.equal(cronAuthorized("Bearer s3cret", { CRON_SECRET: "s3cret", VERCEL_ENV: "production" }), true);
  assert.equal(cronAuthorized("Bearer otro", { CRON_SECRET: "s3cret", VERCEL_ENV: "production" }), false);
  assert.equal(cronAuthorized(null, { CRON_SECRET: "s3cret" }), false);
  assert.equal(cronAuthorized(null, { VERCEL_ENV: "production" }), false);
  assert.equal(cronAuthorized(null, { VERCEL_ENV: "preview" }), false);
  assert.equal(cronAuthorized(null, { VERCEL_ENV: "development" }), false);
  assert.equal(cronAuthorized(null, {}), true); // local
});

test("redirección después de OAuth: solo rutas internas", () => {
  assert.equal(safeReturnPath("/prospectos/meta-inbox"), "/prospectos/meta-inbox");
  assert.equal(safeReturnPath("//evil.com"), "/conectar/meta");
  assert.equal(safeReturnPath("/\\evil.com"), "/conectar/meta");
  assert.equal(safeReturnPath("https://evil.com"), "/conectar/meta");
  assert.equal(safeReturnPath("/ok\r\nSet-Cookie: x"), "/conectar/meta");
  assert.equal(safeReturnPath(undefined), "/conectar/meta");
  // new URL con el origen real nunca sale del dominio
  assert.equal(new URL(safeReturnPath("//evil.com"), "https://axiomaisolutions.org").host, "axiomaisolutions.org");
});

test("firma Telnyx Ed25519: válida, alterada, vieja y sin llave", () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const raw = publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("base64");
  const body = JSON.stringify({ data: { event_type: "call.initiated" } });
  const now = 1_800_000_000;
  const timestamp = String(now);
  const signature = sign(null, Buffer.from(`${timestamp}|${body}`), privateKey).toString("base64");
  const base = { rawBody: body, signature, timestamp, publicKeyB64: raw, nowSeconds: now };
  assert.deepEqual(verifyTelnyxSignature(base), { valid: true, reason: "ok" });
  assert.equal(verifyTelnyxSignature({ ...base, rawBody: body + " " }).reason, "signature_mismatch");
  assert.equal(verifyTelnyxSignature({ ...base, nowSeconds: now + 3600 }).reason, "stale_timestamp");
  assert.equal(verifyTelnyxSignature({ ...base, publicKeyB64: undefined }).reason, "public_key_not_configured");
  assert.equal(verifyTelnyxSignature({ ...base, signature: null }).reason, "missing_headers");
  assert.equal(verifyTelnyxSignature({ ...base, publicKeyB64: "YWJj" }).reason, "bad_public_key");
  assert.equal(verifyTelnyxSignature({ ...base, signature: "no-es-base64!!" }).valid, false);
});

test("webhook de WhatsApp: firma o token; sin token configurado no cambia el comportamiento actual", () => {
  const env = { WHATSAPP_WEBHOOK_TOKEN: "tok-123" };
  assert.equal(whatsappWebhookDecision({ signatureValid: true, env }).accept, true);
  assert.deepEqual(whatsappWebhookDecision({ signatureValid: false, tokenFromQuery: "tok-123", env }), { accept: true, reason: "webhook_token" });
  assert.equal(whatsappWebhookDecision({ signatureValid: false, tokenFromHeader: "tok-123", env }).accept, true);
  assert.deepEqual(whatsappWebhookDecision({ signatureValid: false, tokenFromQuery: "malo", env }), { accept: false, reason: "bad_or_missing_token" });
  assert.equal(whatsappWebhookDecision({ signatureValid: false, env }).accept, false);
  // Hoy (sin token): se acepta en modo observación, igual que antes
  assert.deepEqual(whatsappWebhookDecision({ signatureValid: false, env: {} }), { accept: true, reason: "shadow_unverified" });
  assert.equal(whatsappWebhookDecision({ signatureValid: false, env: { AXIOMOS_WHATSAPP_SIGNATURE_ENFORCE: "true" } }).accept, false);
});
