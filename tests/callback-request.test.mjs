import test from "node:test";
import assert from "node:assert/strict";
import { callbackReply, detectCallbackRequest, parseDay, parseTime } from "../app/lib/callback-request.mjs";

// Domingo 13-dic-2026, 6:09 p. m. en Puerto Rico.
const NOW = new Date("2026-12-13T22:09:00Z");

test("caso Leonor: 'si me llamas mañana' y luego '2pm' → la llamamos nosotros el lunes 14 a las 2:00 p. m.", () => {
  const first = detectCallbackRequest("Si me llamas  mañana", [], NOW);
  assert.ok(first);
  assert.equal(first.exact, false);
  assert.match(callbackReply(first, "Leonor"), /^Claro, Leonor\. ¿A qué hora del lunes 14 de diciembre le conviene que le llamemos\?$/);
  const history = [
    { role: "user", text: "Si me llamas  mañana" },
    { role: "assistant", text: "Claro, Leonor. ¿A qué hora mañana, lunes 14 de diciembre, le conviene que la llamemos?" },
    { role: "user", text: "2pm" },
  ];
  const second = detectCallbackRequest("2pm", history, NOW);
  assert.equal(second.exact, true);
  assert.equal(second.when.toISOString(), "2026-12-14T18:00:00.000Z"); // 2:00 p. m. en PR
  const reply = callbackReply(second, "Leonor");
  assert.equal(reply, "Perfecto, Leonor. Le llamaremos mañana, lunes 14 de diciembre a las 2:00 p. m. desde el 787-450-3679. Si necesita cambiar la hora, solo escríbanos por aquí.");
  assert.doesNotMatch(reply, /puede llamar|puedes llamar/);
});

test("pedidos de llamada en una sola frase", () => {
  const r = detectCallbackRequest("¿Me pueden llamar el martes a las 10 de la mañana?", [], NOW);
  assert.equal(r.when.toISOString(), "2026-12-15T14:00:00.000Z");
  assert.equal(detectCallbackRequest("llámame hoy a las 7pm", [], NOW).when.toISOString(), "2026-12-13T23:00:00.000Z");
  assert.equal(detectCallbackRequest("pueden llamarme mañana en la tarde", [], NOW).label, "mañana, lunes 14 de diciembre en la tarde");
  assert.match(callbackReply(detectCallbackRequest("llamenme por favor", [], NOW)), /¿Qué día y a qué hora/);
});

test("no confunde otras cosas con un pedido de llamada", () => {
  assert.equal(detectCallbackRequest("no me llamen, solo por aquí", [], NOW), null);
  assert.equal(detectCallbackRequest("2pm", [{ role: "assistant", text: "¿Cuántas propiedades tiene?" }], NOW), null);
  assert.equal(detectCallbackRequest("Quiero vender mi aplicación", [], NOW), null);
  assert.equal(detectCallbackRequest("¿Cuánto cuesta el plan?", [], NOW), null);
});

test("día y hora", () => {
  assert.deepEqual(parseDay("pasado mañana", NOW), { y: 2026, m: 11, d: 15 });
  assert.deepEqual(parseDay("el viernes", NOW), { y: 2026, m: 11, d: 18 });
  assert.equal(parseDay("en la mañana", NOW), null);
  assert.deepEqual(parseTime("2:30 p. m."), { h: 14, min: 30 });
  assert.deepEqual(parseTime("a las 3"), { h: 15, min: 0 });
  assert.deepEqual(parseTime("10am"), { h: 10, min: 0 });
});
