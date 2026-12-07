#!/usr/bin/env node
// AxiomAI — print when each word of the script is heard in a WAV (uses the engine's own aligner, $0, no model).
//   node tools/avatar-portrait/word_times.mjs voz.wav "texto…" [es|en]
// Output (JSON): { duration_ms, words: [{ char, t }] }  — char = offset of the word in the text, t = ms.
import fs from "node:fs";
import { alignAudio } from "../../app/lib/avatar-engine/audio-align.mjs";

function readWav(file) {
  const b = fs.readFileSync(file);
  let p = 12, fmt = null, data = null;
  while (p + 8 <= b.length) {
    const id = b.toString("ascii", p, p + 4), size = b.readUInt32LE(p + 4);
    if (id === "fmt ") fmt = { tag: b.readUInt16LE(p + 8), ch: b.readUInt16LE(p + 10), sr: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) };
    if (id === "data") { data = b.subarray(p + 8, p + 8 + size); break; }
    p += 8 + size + (size & 1);
  }
  if (!fmt || !data) throw new Error("WAV no válido");
  const bytes = fmt.bits / 8, n = Math.floor(data.length / bytes / fmt.ch), x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let c = 0; c < fmt.ch; c++) {
      const o = (i * fmt.ch + c) * bytes;
      s += fmt.tag === 3 ? data.readFloatLE(o) : fmt.bits === 16 ? data.readInt16LE(o) / 32768 : data.readInt32LE(o) / 2147483648;
    }
    x[i] = s / fmt.ch;
  }
  return { x, sr: fmt.sr };
}

const [wav, text, lang = "es"] = process.argv.slice(2);
const { x, sr } = readWav(wav);
const r = alignAudio(x, sr, text, lang);
process.stdout.write(JSON.stringify({ duration_ms: r.duration, words: r.words.map((w) => ({ char: w.index, t: Math.round(w.t) })) }));
