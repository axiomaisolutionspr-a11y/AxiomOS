#!/usr/bin/env node
// Exports the phoneme timing of a recording with our own forced aligner (app/lib/avatar-engine/audio-align.mjs).
//   node tools/avatar-neural/align_phones.mjs voz.wav "texto dicho" es  → JSON {phones:[{cls,shape,start,end}], words}
// cls "L" = lips closed (p, b, m, v); "SIL" = pause. Times in ms. The text is converted to how it is spoken
// (numbers, phones, prices) exactly like the renderer does before synthesizing.
import { spawnSync } from "node:child_process";
import { alignAudio } from "../../app/lib/avatar-engine/audio-align.mjs";
import { toSpoken } from "../../app/lib/avatar-engine/spoken.mjs";

const [wav, text, lang = "es"] = process.argv.slice(2);
const r = spawnSync("ffmpeg", ["-v", "error", "-i", wav, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], { maxBuffer: 1 << 28 });
if (r.status !== 0) { console.error("No se pudo leer el audio"); process.exit(1); }
const samples = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length / 4);
const res = alignAudio(samples, 16000, toSpoken(text, lang).text, lang);
console.log(JSON.stringify({ phones: res.phones.map(({ cls, shape, start, end }) => ({ cls, shape, start, end })), words: res.words, duration: res.duration }));
