import test from "node:test";
import assert from "node:assert/strict";
import { nextQualifyingQuestion, normalizeText, scoreLead, summarizeLeads } from "../app/lib/lead-quality.js";

const c = (text) => ({ from: "client", text });
const a = (text) => ({ from: "axira", text });

test("normaliza acentos y mayúsculas", () => {
  assert.equal(normalizeText("¿Cuánto CUESTA el Purificador?"), "¿cuanto cuesta el purificador?");
});

test("prospecto con pueblo, necesidad y visita queda listo", () => {
  const q = scoreLead({ source: "meta_ad", messages: [
    c("Buenas, se me va la luz mucho y necesito algo para la nevera"),
    a("¿En qué pueblo estás?"),
    c("En Caguas, mi casa"),
    c("¿Puedes venir el sábado en la mañana?"),
  ] });
  assert.equal(q.tier, "listo");
  assert.ok(q.score >= 70, String(q.score));
  assert.ok(q.reasons.some((r) => r.key === "pueblo"));
  assert.ok(q.reasons.some((r) => r.key === "visita"));
});

test("solo pregunta el precio desde un anuncio: curioso", () => {
  const q = scoreLead({ source: "meta_ad", messages: [c("Precio?")] });
  assert.equal(q.tier, "curioso");
  assert.ok(q.reasons.some((r) => r.key === "precioSolo"));
});

test("solo 'info' y luego no contesta en 2 días: curioso con puntuación baja", () => {
  const q = scoreLead({ source: "meta_ad", hoursSinceLastClient: 60, messages: [c("info"), a("¡Hola! ¿Lo buscas para tu casa?")] });
  assert.equal(q.tier, "curioso");
  assert.ok(q.score <= 15, String(q.score));
  assert.ok(q.reasons.some((r) => r.key === "silencio48"));
});

test("solo emojis: curioso", () => {
  const q = scoreLead({ source: "meta_ad", messages: [c("👍🔥")] });
  assert.equal(q.tier, "curioso");
  assert.ok(q.reasons.some((r) => r.key === "emoji"));
});

test("'solo estoy mirando' baja la puntuación", () => {
  const q = scoreLead({ messages: [c("Hola, solo estoy mirando por curiosidad")] });
  assert.equal(q.tier, "curioso");
});

test("'ya lo compré' se descarta aunque haya otras señales", () => {
  const q = scoreLead({ source: "referido", messages: [c("Gracias, ya lo compré con otra persona en Bayamón")] });
  assert.equal(q.tier, "descartado");
  assert.ok(q.score <= 5);
});

test("Vega Baja no se confunde con pedir la baja", () => {
  const q = scoreLead({ messages: [c("Vivo en Vega Baja, ¿pueden venir a mi casa?")] });
  assert.notEqual(q.tier, "descartado");
  assert.ok(q.reasons.some((r) => r.key === "pueblo"));
});

test("referido que pide la cita: listo", () => {
  const q = scoreLead({ source: "referido", messages: [c("Hola, José Vega me dio tu número. Quiero ver el purificador en mi casa en Cataño")] });
  assert.equal(q.tier, "listo");
});

test("el vendedor puede cambiar la etiqueta a mano", () => {
  const q = scoreLead({ messages: [c("precio")], manualTier: "listo" });
  assert.equal(q.tier, "listo");
  assert.equal(q.manual, true);
});

test("la puntuación se queda entre 0 y 100", () => {
  const big = scoreLead({ source: "referido", hasAppointment: true, messages: [
    c("Vivo en Ponce, mi casa, se va la luz y necesito para la nevera y el abanico, ¿tienen financiamiento? Llámame hoy 787-555-0000"),
    c("El sábado a las 10 am"), c("Gracias"),
  ] });
  assert.ok(big.score <= 100 && big.score >= 70);
  const small = scoreLead({ source: "meta_ad", hoursSinceLastClient: 80, messages: [c("👀"), a("¿Te ayudo?")] });
  assert.ok(small.score >= 0);
});

test("pregunta siguiente para calificar", () => {
  const q = scoreLead({ messages: [c("Necesito algo para los apagones")] });
  assert.equal(nextQualifyingQuestion(scoreLead({ source: "referido", hasAppointment: true, messages: [c("ok")] })), null);
  assert.match(nextQualifyingQuestion(q).es, /pueblo/);
  const done = scoreLead({ messages: [c("Necesito algo para los apagones, vivo en Caguas, ven el sábado a las 10")] });
  assert.equal(nextQualifyingQuestion(done), null);
});

test("resumen por grupo", () => {
  const s = summarizeLeads([scoreLead({ messages: [c("precio")] }), scoreLead({ messages: [c("ya compré")] })]);
  assert.equal(s.total, 2);
  assert.equal(s.curioso + s.descartado, 2);
});
