import assert from "node:assert/strict";
import test from "node:test";
import { shouldBargeIn, userPart, workingPhrase } from "../app/lib/axira-bargein.mjs";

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

test("una palabra suelta que Axira no dijo la calla", () => {
  assert.equal(shouldBargeIn("cancela", saying), true);
  assert.equal(shouldBargeIn("mañana", saying), true);
  assert.equal(shouldBargeIn("cállate", saying), true);
});

test("una palabra mal oída del eco no la calla", () => {
  assert.equal(shouldBargeIn("hoy dale prioridad a Luiz", saying), false);
  assert.equal(shouldBargeIn("ana solo estaba curiosiando", saying), false);
});

test("mientras piensa (callada) cualquier frase cuenta", () => {
  assert.equal(shouldBargeIn("y también a María", ""), true);
  assert.equal(shouldBargeIn("eh", ""), false);
});

test("avisa que está trabajando según lo que pediste, y no repite para siempre", () => {
  assert.equal(workingPhrase("¿A quién le doy seguimiento hoy?", 0), "Dame un momento, estoy revisando tus clientes.");
  assert.equal(workingPhrase("Busca las citas de mañana", 0), "Déjame buscarlo en el CRM.");
  assert.equal(workingPhrase("Escríbele a Luis que lo llamo luego", 0), "Estoy trabajando en lo que pediste.");
  assert.equal(workingPhrase("x", 1), "Sigo en eso, ya casi.");
  assert.ok(workingPhrase("x", 2));
  assert.equal(workingPhrase("x", 3), null);
});
