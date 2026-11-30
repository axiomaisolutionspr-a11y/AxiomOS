import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { parseInsight, AUTOPILOT_LINE } from "../app/lib/autopilot-calls.mjs";
import { verifyTelnyxWebhook } from "../app/lib/telnyx-webhook-auth.mjs";

const results = ["Call Back", "Resumen en español.", "Information Provided", "New Prospect", "Quiere información de los planes.", "Taller Ruiz", "Ana Ruiz"].map((result) => ({ result }));
const insight = (metadata, extra = {}) => ({ event_type: "conversation_insight_result", payload: { conversation_id: "conv-12345678", metadata, results, ...extra } });

test("acepta una llamada entrante a la línea del Autopilot y lee los resultados en orden", () => {
  const r = parseInsight(insight({ from: "+17875551234", to: AUTOPILOT_LINE, telnyx_agent_target: AUTOPILOT_LINE, telnyx_end_user_target: "+17875551234" }));
  assert.equal(r.ok, true);
  assert.deepEqual(
    [r.record.direction, r.record.caller_phone, r.record.next_action, r.record.call_outcome, r.record.call_classification, r.record.call_reason, r.record.caller_company, r.record.caller_name],
    ["inbound", "+17875551234", "Devolver la llamada", "Information Provided", "New Prospect", "Quiere información de los planes.", "Taller Ruiz", "Ana Ruiz"]);
});

test("ignora llamadas de otras líneas (CRM actual, Mi Autopart)", () => {
  for (const line of ["+17875000289", "+12018392331", "+17874548709"]) {
    assert.deepEqual(parseInsight(insight({ from: "+17875551234", to: line, telnyx_agent_target: line })), { ok: false, reason: "line" });
  }
});

test("ignora otros eventos y conversaciones sin id", () => {
  assert.equal(parseInsight({ event_type: "call.hangup" }).reason, "event");
  assert.equal(parseInsight(insight({ to: AUTOPILOT_LINE }, { conversation_id: "" })).reason, "conversation");
});

test("convierte 'Not provided' en vacío", () => {
  const res = results.map((x, i) => (i >= 5 ? { result: "Not provided" } : x));
  const r = parseInsight(insight({ from: "+17875551234", to: AUTOPILOT_LINE }, { results: res }));
  assert.equal(r.record.caller_name, null);
  assert.equal(r.record.caller_company, null);
});

test("la firma de Telnyx se verifica y se rechaza si el cuerpo cambia", () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const pub = publicKey.export({ format: "der", type: "spki" }).subarray(12).toString("base64");
  const body = JSON.stringify(insight({ to: AUTOPILOT_LINE }));
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = sign(null, Buffer.from(`${ts}|${body}`), privateKey).toString("base64");
  const headers = new Headers({ "telnyx-timestamp": ts, "telnyx-signature-ed25519": sig });
  assert.equal(verifyTelnyxWebhook(body, headers, pub), true);
  assert.equal(verifyTelnyxWebhook(body + " ", headers, pub), false);
  assert.equal(verifyTelnyxWebhook(body, new Headers(), pub), false);
});
