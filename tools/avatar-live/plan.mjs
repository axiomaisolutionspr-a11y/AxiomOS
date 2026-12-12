// Prueba fuera del navegador: el MISMO código de la web escoge las bocas para un audio y un texto.
// Uso: node tools/avatar-live/plan.mjs lib.json audio16k.wav "texto" salida.json
import { readFileSync, writeFileSync } from "node:fs";
import { mouthTrack } from "../../app/lib/axira-live-face.mjs";
const [libPath, wavPath, text, outPath] = process.argv.slice(2);
const lib = JSON.parse(readFileSync(libPath, "utf8"));
const buf = readFileSync(wavPath);
// WAV PCM 16 bits mono: busca el bloque "data".
let p = 12, data = null, sr = 16000;
while (p < buf.length) { const id = buf.toString("ascii", p, p + 4), sz = buf.readUInt32LE(p + 4);
  if (id === "fmt ") sr = buf.readUInt32LE(p + 12); if (id === "data") { data = buf.subarray(p + 8, p + 8 + sz); break; } p += 8 + sz; }
const pcm = new Float32Array(data.length / 2); for (let i = 0; i < pcm.length; i++) pcm[i] = data.readInt16LE(i * 2) / 32768;
const t0 = performance.now();
const tr = mouthTrack(lib, text, pcm, sr, "es");
console.log(`cuadros ${tr.frames.length} en ${(performance.now() - t0).toFixed(0)} ms, tramos de voz ${tr.segs.length}`);
writeFileSync(outPath, JSON.stringify(tr));
