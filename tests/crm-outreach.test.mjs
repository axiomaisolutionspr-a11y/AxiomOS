import test from "node:test";
import assert from "node:assert/strict";
import { toE164, validateMessage, whatsappWindow, windowErrorMessage, bridgeTexml } from "../app/lib/crm-outreach.mjs";

test("números a E.164", () => {
  assert.equal(toE164("787-232-0132"), "+17872320132");
  assert.equal(toE164("17875000289"), "+17875000289");
  assert.equal(toE164("+17874503679"), "+17874503679");
  assert.equal(toE164("12345"), null);
  assert.equal(toE164(""), null);
});

test("mensaje: vacío, largo y normal", () => {
  assert.equal(validateMessage("   ").ok, false);
  assert.equal(validateMessage("x".repeat(1001)).ok, false);
  assert.deepEqual(validateMessage("  Hola Javier \r\n"), { ok: true, value: "Hola Javier" });
});

test("ventana de 24 horas de WhatsApp", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  assert.equal(whatsappWindow(null, now).reason, "sin_mensajes");
  assert.equal(whatsappWindow("2026-11-30T12:00:01Z", now).open, true);
  assert.equal(whatsappWindow("2026-11-30T11:59:59Z", now).open, false);
  assert.equal(whatsappWindow("2026-12-01T13:00:00Z", now).open, false); // fecha futura = sospechosa
  assert.match(windowErrorMessage("ventana_cerrada"), /24 horas/);
});

test("puente: TeXML con el número de la empresa y sin inyección", () => {
  const xml = bridgeTexml("+17875551234", "+17875000289");
  assert.match(xml, /<Dial callerId="\+17875000289" timeout="30"><Number>\+17875551234<\/Number><\/Dial>/);
  assert.throws(() => bridgeTexml('+1787"/><Hangup/>', "+17875000289"));
  assert.throws(() => bridgeTexml("+17875551234", "7875000289"));
  assert.match(bridgeTexml("+17875551234", "+17875000289", 999), /timeout="60"/);
});
