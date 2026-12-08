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

import { brief, hushKind, spokenSteps } from "../app/lib/axira-bargein.mjs";

test("«cállate» y «silencio» la interrumpen siempre", () => {
  const talking = "No te preocupes, para mañana tengo tres prospectos para llamar. Silencio.";
  for (const x of ["callate", "Cállate Axira", "silencio", "basta"]) assert.equal(shouldBargeIn(x, talking), true, x);
  assert.equal(shouldBargeIn("para mañana tengo", talking), false); // eco de su propia voz
  assert.equal(hushKind("cállate para mañana", talking), "quiet"); // con un poco de eco detrás
});
test("«detente» cancela lo pendiente; «cállate» solo la calla", () => {
  for (const x of ["detente", "stop", "ya basta Axira", "espérate", "cállate, detente"]) assert.equal(hushKind(x), "halt", x);
  for (const x of ["cállate", "silencio por favor", "shut up"]) assert.equal(hushKind(x), "quiet", x);
});
test("una orden que empieza con «espérate» no se pierde, y «no» nunca se trata como silencio", () => {
  for (const x of ["espérate, mejor dame los de mañana", "espérate llama a Luis", "no, cállate", "sí", "axira", ""]) assert.equal(hushKind(x), null, x);
});
test("en voz dice solo lo principal y no parte los precios", () => {
  const out = brief("Tienes cinco prospectos. Luis pidió una demo. Ana preguntó precios y quiere que la llamen después de las tres.", 60, "El resto está en pantalla.");
  assert.equal(out, "Tienes cinco prospectos. Luis pidió una demo. El resto está en pantalla.");
  assert.equal(brief("Hola. El plan cuesta $7.99 al mes con todo incluido para ti.", 28), "Hola.");
  assert.equal(brief("Corto.", 80, "X"), "Corto.");
});
test("con muchos pasos siempre dice a quién le escribe", () => {
  const steps = [{ label: "Nota para Luis: llamar" }, { label: "Escribirle a Ana: «hola»", contactsClient: true }, { label: "Enviarle a Pedro la plantilla de seguimiento: «hola»", contactsClient: true }];
  assert.equal(spokenSteps(steps, (n) => `Son ${n} pasos.`), "Son 3 pasos. Escribirle a Ana. Enviarle a Pedro la plantilla de seguimiento.");
});

import { isPause } from "../app/lib/axira-bargein.mjs";
test("«para» o «espera» solos la cortan; dentro de una orden, no", () => {
  for (const x of ["para", "para para", "espera", "un momento", "ya, para"]) assert.equal(isPause(x), true, x);
  for (const x of ["para mañana", "espera dime otra", "un", "ya", "no", ""]) assert.equal(isPause(x), false, x);
});

import { canHearWhileSpeaking, spokenLimit } from "../app/lib/axira-bargein.mjs";
test("iPhone y iPad hablan por turnos; los demás se pueden interrumpir hablando", () => {
  const iphone = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_6 like Mac OS X)" }, ipad = { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X)", maxTouchPoints: 5 };
  const android = { userAgent: "Mozilla/5.0 (Linux; Android 16) Chrome/140", maxTouchPoints: 5 }, mac = { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X)", maxTouchPoints: 0 };
  assert.deepEqual([iphone, ipad, android, mac].map(canHearWhileSpeaking), [false, false, true, true]);
  assert.equal(spokenLimit(iphone), 140);
});
