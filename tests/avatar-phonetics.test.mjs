import assert from "node:assert/strict";
import test from "node:test";
import { buildKeyframes, keyframesDuration, timeAtIndex, weightsAt, SHAPES } from "../app/lib/avatar-engine/phonetics.mjs";

const shapes = (keys) => keys.filter(k => k.shape !== "rest").map(k => k.shape);

test("M/B/P close the lips; vowels keep their shape", () => {
  assert.deepEqual(shapes(buildKeyframes("Mi mamá")), ["mbp", "i", "mbp", "a", "mbp", "a"]);
  assert.deepEqual(shapes(buildKeyframes("Pepe pidió papas")), ["mbp", "e", "mbp", "e", "mbp", "i", "i", "o", "mbp", "a", "mbp", "a", "s"]);
});

test("silent letters and digraphs in Spanish", () => {
  assert.deepEqual(shapes(buildKeyframes("que")), ["e"]);          // silent u
  assert.deepEqual(shapes(buildKeyframes("hola")), ["o", "a"]);    // silent h
  assert.deepEqual(shapes(buildKeyframes("chico")), ["s", "i", "o"]);
});

test("F touches the lower lip; S narrows with partial strength", () => {
  const k = buildKeyframes("fase");
  assert.equal(k.find(x => x.shape === "half").w, 0.9);
  assert.ok(k.find(x => x.shape === "s").w < 0.7);
});

test("English spellings map to sensible shapes", () => {
  // lexicon: "hello" ends with rounded lips (/oʊ/), then "my" closes the lips
  assert.deepEqual(shapes(buildKeyframes("Hello, my name is Axira.", "en")).slice(0, 5), ["e", "o", "u", "mbp", "a"]);
  assert.ok(shapes(buildKeyframes("Thank you", "en")).includes("u"));
});

test("weights are normalized, rest outside the sentence, never NaN", () => {
  const k = buildKeyframes("Buenos días, mi nombre es Axira.");
  for (let t = -50; t < keyframesDuration(k) + 100; t += 7) {
    const w = weightsAt(k, t);
    const sum = Object.values(w).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 1) < 1e-9, `sum ${sum} at ${t}`);
    for (const s of Object.keys(w)) assert.ok(SHAPES.includes(s));
  }
  assert.deepEqual(weightsAt(k, -10), { rest: 1 });
  assert.deepEqual(weightsAt(k, 1e9), { rest: 1 });
});

test("pauses relax the mouth", () => {
  const k = buildKeyframes("Uno, dos.");
  const comma = k.findIndex(x => x.shape === "rest" && x.t > 50);
  assert.ok(comma > 0);
  const w = weightsAt(k, k[comma].t + 20);
  assert.ok(w.rest > 0.8);
});

test("speaking speed is realistic (Spanish ~ 4-7 syllables per second)", () => {
  const text = "Podemos automatizar las operaciones de tu negocio.";
  const syllables = 17;
  const secs = keyframesDuration(buildKeyframes(text)) / 1000;
  const rate = syllables / secs;
  assert.ok(rate > 4 && rate < 7.5, `rate ${rate}`);
});

test("word boundaries map to monotonic times", () => {
  const text = "Muchísimas gracias por comunicarte con nosotros";
  const k = buildKeyframes(text);
  let prev = -1;
  for (const m of text.matchAll(/\S+/g)) { const t = timeAtIndex(k, m.index); assert.ok(t >= prev); prev = t; }
});
