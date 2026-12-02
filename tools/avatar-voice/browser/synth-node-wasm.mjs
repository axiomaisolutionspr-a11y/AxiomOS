// Browser-equivalent pipeline in Node: our Spanish G2P → Kokoro ONNX (onnxruntime-web, WASM) → WAV
// Proof that Spanish Kokoro runs on the browser runtime (onnxruntime-web, WASM) with our own G2P (es-g2p.mjs):
// export the voice (python: np.load(voices-v1.0.bin)["ef_dora"].astype("<f4").tofile("ef_dora.bin")) and vocab.json
// (kokoro_onnx/config.json "vocab"), then: node synth-node-wasm.mjs guion.txt salida.wav
import fs from "node:fs";
import * as ort from "onnxruntime-web";
import { spanishToIPA } from "../../../app/lib/avatar-engine/es-g2p.mjs";
import { toSpoken } from "../../../app/lib/avatar-engine/spoken.mjs";
ort.env.wasm.numThreads = 1;
const vocab = JSON.parse(fs.readFileSync("vocab.json", "utf8"));
const raw = fs.readFileSync("ef_dora.bin"); const voice = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
const t0 = Date.now();
const sess = await ort.InferenceSession.create(fs.readFileSync(process.env.KOKORO_MODEL || "kokoro-v1.0.int8.onnx"), { executionProviders: ["wasm"] });
console.log("modelo cargado en", Date.now() - t0, "ms");
const text = toSpoken(fs.readFileSync(process.argv[2], "utf8").trim(), "es").text;
const sentences = text.match(/[^.!?]+[.!?]*/g).map(s => s.trim()).filter(Boolean);
const chunks = [new Float32Array(3600)];
let synthMs = 0;
for (const s of sentences) {
  const ids = [...spanishToIPA(s)].map(c => vocab[c]).filter(v => v !== undefined).slice(0, 509);
  const n = ids.length;
  const t1 = Date.now();
  const out = await sess.run({
    tokens: new ort.Tensor("int64", BigInt64Array.from([0, ...ids, 0].map(BigInt)), [1, n + 2]),
    style: new ort.Tensor("float32", voice.slice((n - 1) * 256, n * 256), [1, 256]),
    speed: new ort.Tensor("float32", new Float32Array([1]), [1]),
  });
  synthMs += Date.now() - t1;
  chunks.push(out.audio.data, new Float32Array(Math.round(24000 * (/[?!]$/.test(s) ? 0.32 : 0.26))));
}
const len = chunks.reduce((a, c) => a + c.length, 0), pcm = Buffer.alloc(44 + len * 2);
pcm.write("RIFF", 0); pcm.writeUInt32LE(36 + len * 2, 4); pcm.write("WAVEfmt ", 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22); pcm.writeUInt32LE(24000, 24); pcm.writeUInt32LE(48000, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write("data", 36); pcm.writeUInt32LE(len * 2, 40);
let o = 44; for (const c of chunks) for (const v of c) { pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), o); o += 2; }
fs.writeFileSync(process.argv[3], pcm);
console.log(`${(len / 24000).toFixed(1)} s de voz en ${(synthMs / 1000).toFixed(1)} s (WASM 1 hilo)`);
