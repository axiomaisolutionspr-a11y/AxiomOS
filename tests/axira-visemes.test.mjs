import assert from "node:assert/strict";
import test from "node:test";
import { textToVisemes, timeAtChar, timelineDuration, visemeAt, VISEMES } from "../app/lib/axira-visemes.mjs";

test("Spanish letters become mouth shapes", () => {
  const tl = textToVisemes("Hola, mamá");
  const shapes = tl.map(s => s.v);
  assert.deepEqual(shapes, ["o", "slight", "a", "rest", "mbp", "a2", "mbp", "a", "rest"]);
  assert.ok(tl.every(s => VISEMES.includes(s.v)));
});

test("timeline is continuous and ends closed", () => {
  const tl = textToVisemes("¿Qué proceso de tu negocio te gustaría mejorar?");
  for (let i = 1; i < tl.length; i++) assert.equal(tl[i].start, tl[i - 1].start + tl[i - 1].dur);
  assert.equal(tl[tl.length - 1].v, "rest");
  assert.ok(timelineDuration(tl) > 2000 && timelineDuration(tl) < 6000);
});

test("word boundaries map back to the timeline", () => {
  const text = "Hola Rolando";
  const tl = textToVisemes(text);
  const t = timeAtChar(tl, text.indexOf("Rolando"));
  assert.equal(visemeAt(tl, t + 1), "slight");
  assert.equal(visemeAt(tl, -5), "rest");
  assert.equal(visemeAt(tl, 1e9), "rest");
});

test("punctuation pauses with the mouth closed", () => {
  const tl = textToVisemes("Sí. No");
  const stop = tl.find(s => s.v === "rest" && s.dur >= 300);
  assert.ok(stop);
});

test("dicción del español: u muda, ch/ll/rr un solo sonido, palabras enlazadas", () => {
  const v = t => textToVisemes(t).map(s => s.v);
  assert.ok(!v("que").includes("u"));
  assert.ok(!v("guitarra").includes("u"));
  assert.ok(v("pingüino").includes("u"));
  assert.equal(v("lluvia")[0], "slight");
  assert.ok(!v("hola amigo").slice(0, -1).includes("rest"));
});
