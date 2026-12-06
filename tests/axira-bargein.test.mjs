import assert from "node:assert/strict";
import test from "node:test";
import { shouldBargeIn, userPart } from "../app/lib/axira-bargein.mjs";

const saying = "Hoy dale prioridad a Luis, que pidió la demo. Ana solo estaba curioseando.";

test("su propia voz por la bocina no la interrumpe", () => {
  assert.equal(shouldBargeIn("hoy dale prioridad a Luis", saying), false);
  assert.equal(shouldBargeIn("que pidió la demo", saying), false);
  assert.equal(shouldBargeIn("", saying), false);
});

test("la persona hablando encima sí la interrumpe", () => {
  assert.equal(shouldBargeIn("espera", saying), true);
  assert.equal(shouldBargeIn("no me refiero a los de ayer", saying), true);
  assert.equal(shouldBargeIn("Luis pidió la demo pero cancela la cita de Pedro", saying), true);
});

test("«no» no interrumpe si Axira misma lo está diciendo", () => {
  assert.equal(shouldBargeIn("no", "No tengo citas hoy."), false);
});

test("se queda con lo que dijo la persona, sin el eco", () => {
  assert.equal(userPart("hoy dale prioridad espera mejor dame los de mañana", saying), "espera mejor dame los de manana");
  assert.equal(userPart("hoy dale prioridad a luis", saying), "");
});
