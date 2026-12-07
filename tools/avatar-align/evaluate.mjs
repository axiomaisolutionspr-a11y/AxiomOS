// Measures lip-sync timing against the real word/silence times of the audio.
// node evaluate.mjs /tmp/axq [out.json]
//  - "estimado"  = how v2 works today with a voice that sends no word events (text-only estimate),
//                  given every advantage: starts exactly on the first word and knows the real speed.
//  - "audio"     = new aligner on the real audio.
import fs from "node:fs";
import path from "node:path";
import { alignAudio, analyze } from "../../app/lib/avatar-engine/audio-align.mjs";
import { buildKeyframes, keyframesDuration, timeAtIndex, weightsAt } from "../../app/lib/avatar-engine/phonetics.mjs";

export function readWav(file) {
  const b = fs.readFileSync(file);
  let o = 12, sr = 16000, ch = 1, bits = 16, data = null;
  while (o < b.length) {
    const id = b.toString("ascii", o, o + 4), sz = b.readUInt32LE(o + 4);
    if (id === "fmt ") { ch = b.readUInt16LE(o + 10); sr = b.readUInt32LE(o + 12); bits = b.readUInt16LE(o + 22); }
    if (id === "data") data = b.subarray(o + 8, o + 8 + sz);
    o += 8 + sz + (sz & 1);
  }
  if (bits !== 16) throw new Error("only PCM16");
  const n = data.length / 2 / ch, x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = data.readInt16LE(i * 2 * ch) / 32768;
  return { x, sr };
}

const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))] : NaN; };
const open = (keys, t) => { const w = weightsAt(keys, t); return 1 - (w.rest || 0) - 0.8 * (w.mbp || 0); };

/** Audio–mouth offset like SyncNet's AV offset: lag (ms) that best correlates mouth opening with loudness. */
function avOffset(keys, F) {
  const n = F.n, m = new Float32Array(n);
  for (let f = 0; f < n; f++) m[f] = open(keys, f * 10);
  let best = 0, bestC = -Infinity;
  for (let lag = -30; lag <= 30; lag++) {
    let c = 0, a = 0, b = 0;
    for (let f = 30; f < n - 30; f++) { const x = m[f + lag], y = F.en[f]; c += x * y; a += x * x; b += y * y; }
    const r = c / Math.sqrt(a * b + 1e-9);
    if (r > bestC) { bestC = r; best = lag * 10; }
  }
  return { lagMs: best, corr: bestC };
}

/** Fraction of "true silence" time (gaps ≥ 250 ms between words) where the mouth is visibly open. */
function silenceMotion(keys, meta, F) {
  const thr = Math.max(F.floor + 0.22 * (F.peak - F.floor), F.peak - 38);
  let tot = 0, bad = 0;
  for (let f = 0; f < F.n; f++) {
    // silent if this frame and ±150 ms around it are below the speech threshold
    let silent = true;
    for (let k = -15; k <= 15 && silent; k++) { const g = f + k; if (g >= 0 && g < F.n && F.db[g] > thr) silent = false; }
    if (!silent) continue;
    tot++;
    if (open(keys, f * 10) > 0.15) bad++;
  }
  return tot ? bad / tot : 0;
}

export function evaluate(dir, tune) {
  const ids = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
  const rows = [];
  for (const id of ids) {
    const meta = JSON.parse(fs.readFileSync(path.join(dir, id + ".json"), "utf8"));
    const { x, sr } = readWav(path.join(dir, meta.wav));
    const F = analyze(x, sr);
    const A = alignAudio(x, sr, meta.text, meta.lang, { tune });
    // baseline: text estimate, perfect start and perfect global speed
    const K = buildKeyframes(meta.text, meta.lang);
    const first = meta.words[0].t, last = meta.dur - 300 - 0; // audio end minus tail silence
    const kStart = timeAtIndex(K, meta.words[0].i), kEnd = keyframesDuration(K);
    const scale = (last - first) / Math.max(1, kEnd - kStart);
    const estKeys = K.map(k => ({ ...k, t: first + (k.t - kStart) * scale }));
    // truth: first phoneme heard at/after each word event (espeak word events can fire early)
    for (const w of meta.words) { const ph = meta.phones.find(p => p.t >= w.t - 5); if (ph && ph.t - w.t < 400) w.t = ph.t; }
    const errA = [], errE = [];
    for (const w of meta.words) {
      const hit = A.words.reduce((b, a) => (Math.abs(a.index - w.i) < Math.abs(b.index - w.i) ? a : b), A.words[0] || { index: -1e9, t: 0 });
      if (hit && Math.abs(hit.index - w.i) <= 1) errA.push(hit.t - w.t); else errA.push(NaN);
      errE.push(first + (timeAtIndex(K, w.i) - kStart) * scale - w.t);
    }
    const absA = errA.filter(Number.isFinite).map(Math.abs), absE = errE.map(Math.abs);
    rows.push({
      errAudio: errA.map(v => (Number.isFinite(v) ? Math.round(v) : null)), errEst: errE.map(Math.round),
      id, lang: meta.lang, durS: +(meta.dur / 1000).toFixed(1), words: meta.words.length, found: absA.length,
      audio: { med: Math.round(q(absA, 0.5)), p90: Math.round(q(absA, 0.9)), max: Math.round(Math.max(...absA)), lt50: +(absA.filter(v => v < 50).length / meta.words.length).toFixed(2), drift: Math.round(errA.filter(Number.isFinite).slice(-5).reduce((s, v) => s + v, 0) / 5), av: avOffset(A.keys, F), silence: +silenceMotion(A.keys, meta, F).toFixed(3), ms: A.ms },
      estimado: { med: Math.round(q(absE, 0.5)), p90: Math.round(q(absE, 0.9)), max: Math.round(Math.max(...absE)), lt50: +(absE.filter(v => v < 50).length / meta.words.length).toFixed(2), av: avOffset(estKeys, F), silence: +silenceMotion(estKeys, meta, F).toFixed(3) },
    });
  }
  return rows;
}

if (process.argv[1] && process.argv[1].endsWith("evaluate.mjs")) {
  const rows = evaluate(process.argv[2] || "/tmp/axq");
  const pad = (s, n) => String(s).padEnd(n);
  console.log(pad("prueba", 22), pad("dur", 6), "| AUDIO med p90 <50ms  av  silencio |  ESTIMADO med p90 <50ms  av  silencio");
  for (const r of rows) console.log(pad(r.id, 22), pad(r.durS, 6), "|", pad(r.audio.med, 4), pad(r.audio.p90, 4), pad(r.audio.lt50, 5), pad(r.audio.av.lagMs, 4), pad(r.audio.silence, 6), "|", pad(r.estimado.med, 4), pad(r.estimado.p90, 5), pad(r.estimado.lt50, 5), pad(r.estimado.av.lagMs, 5), r.estimado.silence);
  const mean = (k, f) => +(rows.reduce((s, r) => s + r[k][f], 0) / rows.length).toFixed(3);
  console.log("PROMEDIO audio: med", mean("audio", "med"), "p90", mean("audio", "p90"), "<50", mean("audio", "lt50"), "silencio", mean("audio", "silence"), "| estimado: med", mean("estimado", "med"), "p90", mean("estimado", "p90"), "<50", mean("estimado", "lt50"), "silencio", mean("estimado", "silence"));
  if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(rows, null, 1));
}
