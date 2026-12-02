// Axira Avatar Engine — audio-clock lip sync. Uses synthetic speech-like audio so it runs anywhere
// (the realistic measurements with a real voice live in tools/avatar-align, see TEST_RESULTS.md).
import assert from "node:assert/strict";
import test from "node:test";
import { alignAudio, analyze, audioOnlyKeys, speechIslands } from "../app/lib/avatar-engine/audio-align.mjs";
import { weightsAt } from "../app/lib/avatar-engine/phonetics.mjs";
import { toSpoken } from "../app/lib/avatar-engine/spoken.mjs";

const SR = 16000;
let seed = 1;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;

/** Builds audio from segments: v = voiced vowel, m = quiet nasal hum, s = hiss, _ = silence. */
function synth(segs) {
  const parts = [];
  let t = 0;
  const marks = [];
  for (const [kind, ms, mark] of segs) {
    const n = Math.round((ms / 1000) * SR), x = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const ph = (2 * Math.PI * 140 * (t + i)) / SR;
      if (kind === "v") x[i] = 0.3 * (Math.sin(ph) + 0.6 * Math.sin(2 * ph) + 0.5 * Math.sin(3 * ph) + 0.3 * Math.sin(5 * ph));
      else if (kind === "m") x[i] = 0.05 * Math.sin(ph);
      else if (kind === "s") x[i] = 0.09 * rnd();
      else x[i] = 0.0005 * rnd();
    }
    if (mark !== undefined) marks.push({ index: mark, t: (t / SR) * 1000 });
    parts.push(x); t += n;
  }
  const out = new Float32Array(t);
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return { x: out, marks };
}

// "mama sa" ... long pause the text does not show ... "mama"
// timeline: silence 0–300, "mama" 300–690, "sa" 730–970, pause 970–1870, "mama" 1870–2260, silence to 2660
const word = (i) => [["m", 70, i], ["v", 120], ["m", 70], ["v", 130]];
const text = "mama sa mama";
const audio = () => synth([["_", 300], ...word(0), ["_", 40], ["s", 110, 5], ["v", 130], ["_", 900], ...word(8), ["_", 400]]);

test("silences split the audio into speech islands", () => {
  const { x } = audio();
  const isl = speechIslands(analyze(x, SR));
  assert.equal(isl.length, 2, JSON.stringify(isl));
  assert.ok(Math.abs(isl[1].s * 10 - 1870) < 60, "second island starts after the pause: " + isl[1].s * 10);
});

test("words are placed at their real time even after an unexpected pause", () => {
  const { x, marks } = audio();
  const r = alignAudio(x, SR, text, "es");
  assert.equal(r.words.length, 3);
  for (const m of marks) {
    const w = r.words.find(z => z.index === m.index);
    assert.ok(w, `word at ${m.index}`);
    assert.ok(Math.abs(w.t - m.t) < 60, `word ${m.index}: ${w.t} vs ${m.t}`);
  }
});

test("the mouth is closed during silences and after the audio ends", () => {
  const { x } = audio();
  const { keys } = alignAudio(x, SR, text, "es");
  for (const t of [100, 1150, 1400, 1700, 2550]) assert.ok((weightsAt(keys, t).rest ?? 0) > 0.99, `rest at ${t} ms`);
  const open = [420, 900, 2000].map(t => 1 - (weightsAt(keys, t).rest ?? 0));
  assert.ok(open.every(v => v > 0.3), "open while speaking: " + open);
});

test("lips close for M (mbp keyframe inside the nasal segment)", () => {
  const { x } = audio();
  const { keys } = alignAudio(x, SR, text, "es");
  const mbp = keys.filter(k => k.shape === "mbp").map(k => k.t);
  assert.ok(mbp.some(t => t >= 290 && t <= 390), "first m closes the lips: " + mbp);
});

test("no accumulated drift over a long recording (2 minutes, random pauses)", () => {
  const segs = [["_", 250]];
  const words = [];
  for (let i = 0; i < 160; i++) {
    words.push("mama");
    segs.push(...word(i * 5));
    segs.push(["_", i % 9 === 4 ? 500 + (i % 3) * 300 : 30]);
  }
  segs.push(["_", 300]);
  const { x, marks } = synth(segs);
  const r = alignAudio(x, SR, words.join(" "), "es");
  const last = marks.slice(-10).map(m => Math.abs((r.words.find(w => w.index === m.index)?.t ?? 1e9) - m.t));
  assert.ok(Math.max(...last) < 80, "last words: " + last);
  assert.ok(r.ms < 4000, "fast enough: " + r.ms + " ms");
});

test("audio without a script still follows syllables and silences", () => {
  const { x } = audio();
  const keys = audioOnlyKeys(x, SR);
  assert.ok(keys.filter(k => k.shape !== "rest").length >= 3);
  assert.ok((weightsAt(keys, 1050).rest ?? 0) > 0.99);
});

test("spoken form: prices, phones, part numbers and acronyms", () => {
  assert.equal(toSpoken("$17.95", "es").text, "diecisiete dólares con noventa y cinco centavos");
  assert.equal(toSpoken("$1,250", "es").text, "mil doscientos cincuenta dólares");
  assert.equal(toSpoken("787-450-3679", "es").text, "siete ocho siete, cuatro cinco cero, tres seis siete nueve");
  assert.equal(toSpoken("$29.99", "en").text, "twenty-nine dollars and ninety-nine cents");
  assert.equal(toSpoken("31,000", "es").text, "treinta y un mil");
  assert.equal(toSpoken("ATH Móvil", "es").text, "a te hache Móvil");
  assert.equal(toSpoken("más IVU", "es").text, "más IVU");
  assert.match(toSpoken("PN-4521A", "es").text, /^pe ene, cuatro cinco dos uno a$/);
  const r = toSpoken("Llame al 787-450-3679 hoy.", "es");
  assert.equal(r.map.length, r.text.length + 1);
  assert.equal(r.map[r.text.indexOf("hoy")], "Llame al 787-450-3679 hoy.".indexOf("hoy"));
});
