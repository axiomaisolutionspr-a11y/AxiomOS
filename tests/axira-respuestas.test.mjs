import assert from "node:assert/strict";
import test from "node:test";
import { existsSync } from "node:fs";
import { matchRespuesta, RESPUESTAS } from "../app/lib/axira-respuestas.mjs";

const id = (q, lang) => matchRespuesta(q, lang)?.id ?? null;

test("precio del plan básico", () => {
  assert.equal(id("¿Cuánto cuesta?"), "r3_precio");
  assert.equal(id("cuales son los precios"), "r3_precio");
  assert.equal(id("Cuánto cobran al mes por el CRM"), "r3_precio");
});

test("precio del plan pro", () => {
  assert.equal(id("¿Y cuánto cuesta el plan Pro?"), "r4_pro");
  assert.equal(id("precio del pro"), "r4_pro");
});

test("qué es y qué hace", () => {
  assert.equal(id("¿Qué es AxiomAI?"), "r2_que_es");
  assert.equal(id("quienes son ustedes"), "r2_que_es");
  assert.equal(id("¿Qué haces tú?"), "r5_que_hace");
  assert.equal(id("en qué me puedes ayudar"), "r5_que_hace");
});

test("cita, persona y despedida", () => {
  assert.equal(id("Quiero una demostración"), "r6_cita");
  assert.equal(id("¿Puedo sacar una cita?"), "r6_cita");
  assert.equal(id("Quiero hablar con una persona"), "r7_persona");
  assert.equal(id("que me llamen por favor"), "r7_persona");
  assert.equal(id("adiós"), "r8_despedida");
  assert.equal(id("ok gracias, hasta luego"), "r8_despedida");
});

test("ante la duda contesta el cerebro (null)", () => {
  assert.equal(id("hola"), null);
  assert.equal(id("gracias"), null);
  assert.equal(id("¿cuánto cuesta un robot de limpieza PUDU?"), null);
  assert.equal(id("cuanto cuestan los mensajes de whatsapp"), null);
  assert.equal(id("How much does it cost?", "en"), null);
  assert.equal(id("tengo una barbería en Caguas con tres empleados y quiero saber si me conviene el CRM o no y cuánto cuesta"), null);
});

test("cada respuesta tiene su video en public", () => {
  for (const k of Object.keys(RESPUESTAS)) assert.ok(existsSync(new URL(`../public/axira/respuestas/${k}.mp4`, import.meta.url)), k);
  assert.ok(existsSync(new URL("../public/axira/respuestas/r0_escucha.mp4", import.meta.url)));
});
