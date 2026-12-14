import test from "node:test";
import assert from "node:assert/strict";
import { scheduledContactLine } from "../app/lib/callback-request.mjs";
import { followUpDecision, hasScheduledContact } from "../app/lib/axira-followups.mjs";

const leonorCall = "2026-12-14T18:00:00.000Z"; // lunes 14-dic, 2:00 p. m. PR

test("Leonor: el lunes 8:27 a. m. Axira sabe que la llamada es HOY a las 2:00 p. m.", () => {
  const line = scheduledContactLine(leonorCall, new Date("2026-12-14T12:27:00Z"));
  assert.match(line, /HOY, lunes 14 de diciembre a las 2:00 p\. m\./);
  assert.match(line, /nunca digas "mañana" si es hoy/);
});

test("El domingo en la noche dice mañana", () => {
  assert.match(scheduledContactLine(leonorCall, new Date("2026-12-14T00:00:00Z")), /mañana, lunes 14 de diciembre/);
});

test("Sin contacto futuro no se añade nada (aviso genérico o ya pasó)", () => {
  assert.equal(scheduledContactLine(null), "");
  assert.equal(scheduledContactLine("2026-12-14T12:00:00Z", new Date("2026-12-14T12:05:00Z")), "");
  assert.equal(scheduledContactLine(leonorCall, new Date("2026-12-14T19:00:00Z")), "");
});

test("Leonor: no se manda el seguimiento automático con la llamada pautada (antes y después de las 2)", () => {
  const lastUser = "2026-12-13T22:09:23Z";
  assert.equal(hasScheduledContact(leonorCall, lastUser, new Date("2026-12-14T12:23:00Z")), true);
  assert.equal(hasScheduledContact(leonorCall, "2026-12-14T12:29:00Z", new Date("2026-12-14T19:00:00Z")), true);
  const conv = { last_user_text: "2pm", user_texts: ["2pm"], identity: "7875303215" };
  assert.deepEqual(followUpDecision(conv, { scheduledContact: true }), { send: false, reason: "contacto_pautado" });
});

test("El aviso genérico 'revisar ahora' no bloquea el seguimiento", () => {
  const lastUser = "2026-12-14T10:00:00Z";
  assert.equal(hasScheduledContact("2026-12-14T10:00:05Z", lastUser, new Date("2026-12-14T15:00:00Z")), false);
  assert.equal(hasScheduledContact(null, lastUser), false);
  assert.equal(hasScheduledContact("2026-12-01T10:00:00Z", lastUser, new Date("2026-12-14T15:00:00Z")), false);
});
