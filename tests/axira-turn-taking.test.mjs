import test from "node:test";
import assert from "node:assert/strict";
import { isEcho, shouldBargeIn, userTranscript, words, END_OF_TURN_MS } from "../app/lib/axira-turn-taking.mjs";

const SPOKEN = "Hola, soy Axira de AxiomAI Solutions. ¿En qué te puedo ayudar hoy con tu negocio?";

test("normaliza acentos y signos", () => {
  assert.deepEqual(words("¡Espérate, Axira!"), ["esperate", "axira"]);
});

test("su propia voz por las bocinas es eco y no la interrumpe", () => {
  assert.equal(isEcho("soy axira de axiomai", SPOKEN), true);
  assert.equal(isEcho("en que te puedo ayudar hoy", SPOKEN), true);
  assert.equal(shouldBargeIn("te puedo ayudar hoy con tu negocio", SPOKEN), false);
  assert.equal(shouldBargeIn("", SPOKEN), false);
});

test("cuando la persona habla, Axira se calla", () => {
  assert.equal(shouldBargeIn("quiero saber el precio", SPOKEN), true);
  assert.equal(shouldBargeIn("espera", SPOKEN), true);
  assert.equal(shouldBargeIn("para", SPOKEN), true);
  assert.equal(shouldBargeIn("oye una pregunta", SPOKEN), true);
  // Mezcla de eco y palabras propias: basta con dos palabras propias.
  assert.equal(shouldBargeIn("ayudar necesito una cita", SPOKEN), true);
});

test("una sola palabra suelta que no es de alto no la interrumpe (ruido)", () => {
  assert.equal(shouldBargeIn("mmm", SPOKEN), false);
});

test("lo que dijo la persona se conserva y el eco se descarta", () => {
  assert.equal(userTranscript([{ text: "soy Axira de AxiomAI", echo: true }, { text: "espera quiero", echo: false }, { text: " una cita mañana ", echo: false }]), "espera quiero una cita mañana");
  assert.equal(userTranscript([]), "");
});

test("la pausa de fin de turno es de poco más de un segundo", () => {
  assert.ok(END_OF_TURN_MS >= 900 && END_OF_TURN_MS <= 2000);
});
