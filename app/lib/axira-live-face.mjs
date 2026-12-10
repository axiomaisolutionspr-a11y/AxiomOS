// Cara en vivo de Axira: escoge, cuadro por cuadro, una boca REAL de su video para cada sonido de la voz.
//
// 1. planFromAudio(): reparte el texto (sonidos con duraciones medidas en su dicción) sobre los tramos donde
//    la voz suena de verdad (energía del audio). En los silencios la boca se cierra.
// 2. targetsFromPlan(): forma de boca deseada en cada cuadro (25 por segundo), con coarticulación suave y
//    labios cerrados obligatorios en m, b y p (el instante antes de la explosión).
// 3. pickMouths(): Viterbi sobre la biblioteca (lib.json): la boca real más parecida en cada cuadro, prefiriendo
//    seguir la secuencia real del video (cuadro siguiente) para que el movimiento sea el de ella.
// El mismo código corre en el navegador y en la prueba de Node (tools/avatar-live/plan.mjs).
import { textToVisemes } from "./axira-visemes.mjs";

const FPS = 25;
const SHAPE_W = [9, 3, 3, 1.2, 1, 1.5]; // apertura, ancho, labios por fuera, redondeo, embudo, mandíbula

/** Análisis del audio cada 10 ms: energía (dB) y si hay VOZ (periodicidad de las cuerdas vocales).
 *  La periodicidad separa la voz de la respiración y del ruido, que tienen energía pero no tono. */
export function analyzeAudio(pcm, sampleRate) {
  // Pasa a ~8 kHz (suficiente para el tono) promediando muestras.
  const dec = Math.max(1, Math.round(sampleRate / 8000)), sr = sampleRate / dec;
  const x = new Float32Array(Math.floor(pcm.length / dec));
  for (let i = 0; i < x.length; i++) { let s = 0; for (let k = 0; k < dec; k++) s += pcm[i * dec + k]; x[i] = s / dec; }
  const hop = Math.round(sr * 0.01), win = Math.round(sr * 0.03);
  const n = Math.max(0, Math.floor((x.length - win) / hop));
  const db = new Float32Array(n), voiced = new Float32Array(n);
  const lagMin = Math.round(sr / 400), lagMax = Math.round(sr / 75);
  for (let i = 0; i < n; i++) {
    const o = i * hop; let e = 0;
    for (let j = 0; j < win; j++) e += x[o + j] * x[o + j];
    db[i] = 10 * Math.log10(e / win + 1e-10);
    if (e < 1e-7) continue;
    let best = 0;
    for (let L = lagMin; L <= lagMax; L++) {
      let c = 0, e2 = 0;
      for (let j = 0; j < win - L; j++) { c += x[o + j] * x[o + j + L]; e2 += x[o + j + L] * x[o + j + L]; }
      const r = c / Math.sqrt(e * e2 + 1e-12); if (r > best) best = r;
    }
    voiced[i] = best;
  }
  return { db, voiced, step: 0.01 };
}

/** Tramos con voz [inicio, fin] en segundos. */
export function speechSegments(pcm, sampleRate, an = analyzeAudio(pcm, sampleRate)) {
  const { db, voiced } = an, n = db.length;
  const sorted = Array.from(db).sort((a, b) => a - b);
  const peak = sorted[Math.floor(n * 0.95)] ?? -20;
  const on = Array.from(db, (v, i) => v > peak - 30 && voiced[i] > 0.45);
  const fill = (val, maxLen) => {
    for (let i = 0; i < n;) {
      if (on[i] === val) { i++; continue; }
      let j = i; while (j < n && on[j] !== val) j++;
      if (i > 0 && j < n && j - i <= maxLen) for (let k = i; k < j; k++) on[k] = val;
      i = j;
    }
  };
  fill(true, 16);   // consonantes sordas (s, t, p, f) dentro de la palabra: < 160 ms sin tono
  fill(false, 5);   // tono aislado < 50 ms = ruido
  const segs = [];
  for (let i = 0; i < n;) {
    if (!on[i]) { i++; continue; }
    let j = i; while (j < n && on[j]) j++;
    // Las consonantes sordas al principio/final de la frase (s final) también mueven la boca.
    segs.push([Math.max(0, i * 0.01 - 0.04), j * 0.01 + 0.06]); i = j;
  }
  return segs;
}

/** Centros de sílaba: picos de energía con voz (una vocal cada uno, más o menos). */
export function syllablePeaks(an) {
  const { db, voiced } = an, n = db.length, sm = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = -3; k <= 3; k++) if (i + k >= 0 && i + k < n) { s += db[i + k]; c++; } sm[i] = s / c; }
  const peaks = [];
  for (let i = 2; i < n - 2; i++) {
    if (voiced[i] < 0.5 || sm[i] < sm[i - 1] || sm[i] < sm[i + 1]) continue;
    let lo = sm[i]; for (let k = 1; k < 12 && i - k >= 0; k++) lo = Math.min(lo, sm[i - k]);
    let lo2 = sm[i]; for (let k = 1; k < 12 && i + k < n; k++) lo2 = Math.min(lo2, sm[i + k]);
    if (sm[i] - Math.max(lo, lo2) < 2) continue;                 // prominencia ≥ 2 dB
    if (peaks.length && i - peaks[peaks.length - 1] < 7) { if (sm[i] > sm[peaks[peaks.length - 1]]) peaks[peaks.length - 1] = i; continue; }
    peaks.push(i);
  }
  return peaks.map(i => i * 0.01);
}

/** Plan de sonidos [{v, start, end}] en segundos, ajustado a la voz real.
 *  - Las pausas del texto (comas, puntos) se emparejan con los silencios del audio (DTW).
 *  - Dentro de cada tramo de voz, las vocales se emparejan con los centros de sílaba (warpToPeaks).
 *  - Ningún sonido cruza un silencio: en los silencios la boca descansa. */
export function planFromAudio(text, segs, lang = "es", peaks = null) {
  const tl = textToVisemes(text, lang).map(s => ({ ...s, start: s.start / 1000, dur: s.dur / 1000 }));
  if (!segs.length) return [];
  // Tiempo "hablado" del texto (sin pausas) y dónde caen las pausas del texto.
  const speak = [], textBreaks = [];
  let x = 0;
  for (const s of tl) {
    if (s.v === "rest") { if (x > 0 && (!textBreaks.length || textBreaks[textBreaks.length - 1].x !== x)) textBreaks.push({ x, w: s.dur }); continue; }
    speak.push({ v: s.v, x0: x, x1: x + s.dur }); x += s.dur;
  }
  const textTotal = x;
  if (!speak.length) return [];
  if (textBreaks.length && textBreaks[textBreaks.length - 1].x >= textTotal - 1e-6) textBreaks.pop();
  // Tiempo hablado del audio y dónde están sus silencios.
  const cum = []; let acc = 0;
  for (const [s, e] of segs) { cum.push(acc); acc += e - s; }
  const audioTotal = acc, k = audioTotal / textTotal;
  const gaps = cum.slice(1);                                       // silencio m: entre el tramo m y m+1
  // DTW: pausa del texto ↔ silencio del audio (en tiempo hablado).
  const A = textBreaks.length, B = gaps.length;
  const D = Array.from({ length: A + 1 }, () => new Float64Array(B + 1).fill(1e9)), M = Array.from({ length: A + 1 }, () => new Int8Array(B + 1));
  D[0][0] = 0;
  for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) {
    if (i && j) { const c = D[i - 1][j - 1] + Math.abs(textBreaks[i - 1].x * k - gaps[j - 1]); if (c < D[i][j]) { D[i][j] = c; M[i][j] = 1; } }
    if (i) { const c = D[i - 1][j] + (textBreaks[i - 1].w > 0.3 ? 0.6 : 0.25); if (c < D[i][j]) { D[i][j] = c; M[i][j] = 2; } }
    if (j) { const c = D[i][j - 1] + 0.2; if (c < D[i][j]) { D[i][j] = c; M[i][j] = 3; } }
  }
  const pts = [[0, 0]];
  const pairs = [];
  for (let i = A, j = B; i || j;) { const m = M[i][j]; if (m === 1) { pairs.push([textBreaks[i - 1].x, gaps[j - 1]]); i--; j--; } else if (m === 2) i--; else j--; }
  pairs.reverse().forEach(p => pts.push(p));
  pts.push([textTotal, audioTotal]);
  const tw = (xx) => { let q = 1; while (q < pts.length - 1 && pts[q][0] < xx) q++; const [a0, b0] = pts[q - 1], [a1, b1] = pts[q]; return a1 > a0 ? b0 + (xx - a0) * (b1 - b0) / (a1 - a0) : b0; };
  const toReal = (y) => {                                          // tiempo hablado del audio → segundos reales
    for (let m = segs.length - 1; m >= 0; m--) if (y >= cum[m] - 1e-9) return { t: segs[m][0] + Math.min(y - cum[m], segs[m][1] - segs[m][0]), m };
    return { t: segs[0][0], m: 0 };
  };
  let plan = speak.map(s => {
    const a0 = toReal(tw(s.x0)), a1 = toReal(tw(s.x1));
    const end = a1.m === a0.m ? a1.t : segs[a0.m][1];            // no cruza el silencio
    return { v: s.v, start: a0.t, end: Math.max(end, a0.t + 0.02), seg: a0.m };
  });
  if (peaks && peaks.length > 2) plan = warpToPeaks(plan, peaks, segs);
  return plan.map(({ v, start, end }) => ({ v, start, end }));
}

const VOW = new Set(["a", "a2", "e", "i", "o", "u"]);
/** Corrige el reparto: cada vocal del texto se empareja (DTW, en orden) con un centro de sílaba del audio y
 *  todo lo demás se estira entre esas anclas. Así la boca no se adelanta ni se atrasa dentro de una frase. */
function warpToPeaks(plan, peaks, segs) {
  const out = plan.slice();
  segs.forEach(([s0, s1], m) => {
    const idx = []; plan.forEach((p, i) => { if (p.seg === m) idx.push(i); });
    const vi = idx.filter(i => VOW.has(plan[i].v)), vt = vi.map(i => (plan[i].start + plan[i].end) / 2);
    const pk = peaks.filter(t => t > s0 && t < s1);
    const A = vt.length, B = pk.length;
    if (A < 2 || B < 2) return;
    const SKIP_A = 0.07, SKIP_B = 0.06;               // vocal sin pico (diptongo) / pico sin vocal
    const D = Array.from({ length: A + 1 }, () => new Float64Array(B + 1).fill(1e9)), M = Array.from({ length: A + 1 }, () => new Int8Array(B + 1));
    D[0][0] = 0;
    for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) {
      if (i && j) { const c = D[i - 1][j - 1] + Math.min(Math.abs(vt[i - 1] - pk[j - 1]), 0.5); if (c < D[i][j]) { D[i][j] = c; M[i][j] = 1; } }
      if (i) { const c = D[i - 1][j] + SKIP_A; if (c < D[i][j]) { D[i][j] = c; M[i][j] = 2; } }
      if (j) { const c = D[i][j - 1] + SKIP_B; if (c < D[i][j]) { D[i][j] = c; M[i][j] = 3; } }
    }
    const anc = [];
    for (let i = A, j = B; i || j;) { const mm = M[i][j]; if (mm === 1) { if (Math.abs(vt[i - 1] - pk[j - 1]) < 0.35) anc.push([vt[i - 1], pk[j - 1]]); i--; j--; } else if (mm === 2) i--; else j--; }
    anc.reverse();
    const pts = [[s0, s0]];
    for (const p of anc) if (p[0] > pts[pts.length - 1][0] + 0.03 && p[1] > pts[pts.length - 1][1] + 0.03 && p[0] < s1 - 0.03 && p[1] < s1 - 0.03) pts.push(p);
    pts.push([s1, s1]);
    const warp = (t) => { let q = 1; while (q < pts.length - 1 && pts[q][0] < t) q++; const [a0, b0] = pts[q - 1], [a1, b1] = pts[q]; return a1 > a0 ? b0 + (t - a0) * (b1 - b0) / (a1 - a0) : b0; };
    for (const i of idx) { const st = warp(plan[i].start), en = Math.min(s1, warp(plan[i].end)); out[i] = { ...plan[i], start: st, end: Math.max(en, st + 0.02) }; }
  });
  return out;
}

/** Forma deseada por cuadro (o null = boca en reposo) y si los labios DEBEN cerrar. */
export function targetsFromPlan(plan, lib, duration) {
  const n = Math.ceil(duration * FPS) + 1;
  const T = lib.targets;
  const want = Array.from({ length: n }, () => null), close = new Array(n).fill(false);
  for (const p of plan) {
    const f0 = Math.floor(p.start * FPS), f1 = Math.max(f0 + 1, Math.round(p.end * FPS));
    for (let f = f0; f < f1 && f < n; f++) want[f] = T[p.v] || T.slight;
    if (p.v === "mbp") {
      // Labios cerrados ~80 ms (lo que dura el cierre de una m, b o p real), centrados en el sonido.
      const c = (p.start + p.end) / 2;
      const a = Math.max(0, Math.round((c - 0.045) * FPS)), b = Math.min(n - 1, Math.round((c + 0.045) * FPS));
      for (let f = a; f <= Math.max(a + 1, b) && f < n; f++) close[f] = true;
    }
  }
  // Coarticulación: la boca anticipa el siguiente sonido y no salta (media ponderada de ±2 cuadros).
  const dim = lib.features.length, rest = T.rest;
  const smooth = want.map((w, i) => {
    if (!w) return null;
    const acc = new Array(dim).fill(0); let ws = 0;
    for (let d = -2; d <= 2; d++) {
      const v = want[i + d] || (i + d >= 0 && i + d < n ? rest : null); if (!v) continue;
      const wt = [0.12, 0.22, 0.4, 0.2, 0.06][d + 2]; ws += wt;
      for (let k = 0; k < dim; k++) acc[k] += v[k] * wt;
    }
    return acc.map(v => v / ws);
  });
  return { want: smooth, close };
}

/** Índice de la boca (celda del atlas) para cada cuadro. 0 = labios cerrados de la foto. */
export function pickMouths(lib, { want, close }) {
  const F = lib.frames, N = F.length, n = want.length;
  const usable = F.map(f => !f.skip);
  const cost = (j, t) => {
    if (!usable[j]) return 1e9;
    if (close[t]) return j === 0 ? 0 : F[j].f[0] < 0.012 ? 0.5 : 1e6;          // m/b/p: cerrada de verdad
    if (!want[t]) return j === 0 ? 0 : 1e6;                                       // silencio: reposo
    let c = 0; const a = F[j].f, b = want[t];
    for (let k = 0; k < a.length; k++) { const d = (a[k] - b[k]) * SHAPE_W[k]; c += d * d; }
    return c * 40;
  };
  const trans = (i, j) => {
    if (i === j) return 0.05;                 // quedarse quieta mucho rato se ve congelado
    const si = F[i].src ?? i - 1, sj = F[j].src ?? j - 1;
    if (si >= 0 && sj === si + 1) return 0;   // secuencia real del video (cuadro siguiente)
    if (i === 0 || j === 0) return 0.25;
    let d = 0; const a = F[i].f, b = F[j].f;
    for (let k = 0; k < 3; k++) d += Math.abs(a[k] - b[k]) * SHAPE_W[k];
    return 0.35 + d * 0.6;
  };
  let prev = new Float64Array(N), cur = new Float64Array(N);
  const back = Array.from({ length: n }, () => new Int32Array(N));
  for (let j = 0; j < N; j++) prev[j] = cost(j, 0);
  const cand = []; for (let j = 0; j < N; j++) if (usable[j]) cand.push(j);
  for (let t = 1; t < n; t++) {
    for (const j of cand) {
      const cj = cost(j, t);
      if (cj >= 1e6) { cur[j] = 1e12; continue; }
      let best = 1e15, arg = 0;
      for (const i of cand) { const v = prev[i] + trans(i, j); if (v < best) { best = v; arg = i; } }
      cur[j] = best + cj; back[t][j] = arg;
    }
    for (let j = 0; j < N; j++) if (!usable[j]) cur[j] = 1e15;
    [prev, cur] = [cur, prev];
  }
  let j = 0, best = 1e15;
  for (let k = 0; k < N; k++) if (prev[k] < best) { best = prev[k]; j = k; }
  const path = new Array(n);
  for (let t = n - 1; t >= 0; t--) { path[t] = j; j = back[t][j]; }
  return path;
}

/** Todo junto: texto + audio → boca por cuadro (25 fps). */
export function mouthTrack(lib, text, pcm, sampleRate, lang = "es") {
  const an = analyzeAudio(pcm, sampleRate);
  const segs = speechSegments(pcm, sampleRate, an);
  const duration = pcm.length / sampleRate;
  const plan = planFromAudio(text, segs, lang, syllablePeaks(an));
  const tg = targetsFromPlan(plan, lib, duration);
  return { fps: FPS, frames: pickMouths(lib, tg), plan, segs, duration };
}

/** Apertura 0..1 de la boca escogida (para el brillo y las barras). */
export const openness = (lib, j) => Math.min(1, (lib.frames[j]?.f[0] || 0) / 0.18);
