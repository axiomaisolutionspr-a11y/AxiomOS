import test from "node:test";
import assert from "node:assert/strict";
import { pendingDecision } from "../app/lib/whatsapp-pending.mjs";
import { commandInstructions } from "../app/lib/axira-command-ai.mjs";

const now = new Date("2026-12-18T15:00:00Z");
const p = { created_at: "2026-12-17T18:10:00Z", sent_at: null, canceled_at: null };

test("El mensaje en espera sale cuando el cliente contesta", () => {
  assert.deepEqual(pendingDecision(p, "Hola, sí me interesa", now), { send: true });
});
test("No sale si el cliente pide baja, si venció (14 días) o si ya salió", () => {
  assert.equal(pendingDecision(p, "no me interesa", now).cancel, true);
  assert.equal(pendingDecision(p, "hola", new Date("2027-01-05T00:00:00Z")).cancel, true);
  assert.equal(pendingDecision({ ...p, sent_at: "2026-12-18T10:00:00Z" }, "hola", now).send, false);
});
test("Habla con tu CRM puede dar los precios vigentes y explica el mensaje en espera", () => {
  const ins = commandInstructions();
  assert.doesNotMatch(ins, /sin precios ni promesas/);
  assert.match(ins, /PRECIOS VIGENTES/);
  assert.match(ins, /EN ESPERA/);
});
