// AxiomAI Video Engine — spec validation, timeline and on-screen text (pure functions).
import assert from "node:assert/strict";
import test from "node:test";
import { assColor, assTime, buildASS, wrap } from "../app/lib/video-engine/ass.mjs";
import { FORMATS, normalizeSpec, timeline } from "../app/lib/video-engine/spec.mjs";

const base = { format: "9:16", scenes: [{ voiceover: "Hola", layers: [{ type: "text", style: "title", text: "Hola" }] }, { duration: 3, layers: [{ type: "text", style: "bullets", items: ["a", "b"] }], transition: "slideup" }] };

test("spec: defaults, formats and validation messages in Spanish", () => {
  const s = normalizeSpec(base);
  assert.equal(s.w, FORMATS["9:16"].w); assert.equal(s.h, 1920); assert.equal(s.fps, 30);
  assert.equal(s.scenes[0].transition, "none"); assert.equal(s.scenes[1].transition, "slideup");
  assert.throws(() => normalizeSpec({ scenes: [] }), /al menos una escena/);
  assert.throws(() => normalizeSpec({ scenes: [{ layers: [{ type: "image" }] }] }), /necesita "src"/);
  assert.throws(() => normalizeSpec({ scenes: [{ layers: [{ type: "presenter" }] }] }), /presentador o persona hablando necesita voz/);
});

test("timeline: transitions overlap the previous scene", () => {
  const sc = [{ length: 4, transition: "none" }, { length: 6, transition: "fade" }, { length: 3, transition: "none" }];
  const t = timeline(sc, 0.5);
  assert.deepEqual(t.map(x => +x.start.toFixed(2)), [0, 3.5, 9.5]);
  assert.equal(+t[2].end.toFixed(2), 12.5);
});

test("ass: colors, times, wrapping and karaoke captions", () => {
  assert.equal(assColor("#2F6BFF"), "&H00FF6B2F");
  assert.equal(assTime(61.5), "0:01:01.50");
  assert.deepEqual(wrap("uno dos tres cuatro", 8), ["uno dos", "tres", "cuatro"]);
  const s = normalizeSpec(base);
  s.scenes.forEach((sc, i) => { sc.start = i * 4; sc.end = i * 4 + 4; });
  s.scenes[0].words = [{ text: "Hola,", t: 0.2 }, { text: "mundo", t: 0.6 }];
  const ass = buildASS(s, s.scenes);
  assert.match(ass, /PlayResX: 1080/);
  assert.match(ass, /Style: Caption,Poppins/);
  assert.equal((ass.match(/,Caption,/g) || []).length, 2, "one event per spoken word");
  assert.match(ass, /\\1c&H00B0FF7F/i, "spoken word highlighted in the brand accent color (CapCut-style)");
  assert.match(ass, /HOLA,/, "vertical captions are uppercase (short-form style)");
});

test("ass: long bullets wrap with a real line break, never a visible backslash", () => {
  const s = normalizeSpec({ format: "9:16", scenes: [{ duration: 3, layers: [{ type: "text", style: "bullets", items: ["Diagnóstico computarizado completo"] }] }] });
  s.scenes[0].start = 0; s.scenes[0].end = 3;
  const line = buildASS(s, s.scenes).split("\n").find(l => l.includes("Diagnóstico"));
  assert.match(line, /(computarizado|Diagnóstico)\\N(\\h){6}(completo|computarizado)/, "wrapped line indented under the text with hard spaces");
  assert.doesNotMatch(line, /\\\\N/);
});

test("ass: slides are eased (far-origin rotation), never a linear \\move", () => {
  const s = normalizeSpec({ format: "9:16", scenes: [{ duration: 3, layers: [
    { type: "text", style: "bullets", items: ["Frenos", "Aceite"] },
    { type: "text", style: "subtitle", text: "Hola", anim: "slide-up" }] }] });
  s.scenes[0].start = 0; s.scenes[0].end = 3;
  const ev = buildASS(s, s.scenes).split("\n").filter((l) => /Bullet|Subtitle/.test(l) && l.startsWith("Dialogue"));
  assert.ok(ev.length >= 3);
  for (const l of ev) {
    assert.doesNotMatch(l, /\\move\(/);
    assert.match(l, /\\org\(-?\d+,-?\d+\)\\frz-?0\.\d+\\t\(0,\d+,0\.45,\\frz0\)/);
  }
});
