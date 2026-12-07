// Axira Avatar Engine — audio-driven lip sync (forced alignment, no ML model, no server, $0).
//
// The text says WHICH mouth shapes happen; the audio says WHEN. This module reads the real audio
// (any voice: Telnyx/Katie recordings, Azure, Kokoro, an uploaded MP3/WAV, a phone call) and places
// every sound of the script at the moment it is actually heard. The result is a keyframe timeline
// whose clock IS the audio, so the mouth cannot drift, and it is closed whenever the audio is silent.
//
// Pipeline
//   1. analyze()  — 10 ms frames: loudness, high-frequency ratio (s/f/ch), voicing (periodicity).
//   2. islands    — speech regions separated by real silences (≥ 220 ms).
//   3. one segmental Viterbi over the whole recording places each phoneme class
//      (vowel / lip closure / f / s / other consonant / optional silence between words) using
//      acoustic scores + duration priors. Each state is searched in a window around its expected
//      position in *speech time*, so pauses the text does not show cannot shift it. Phones may be
//      skipped at a cost (English spelling often does not match pronunciation).
//   5. keyframes  — the same { t, shape, w, index } format the renderer already uses.
//
// Works in the browser (Float32Array from decodeAudioData) and in Node (video export / tests).

import { phonesOf } from "./phonetics.mjs";

export const HOP_MS = 10;

/* ----------------------------------------------------------------- 1. features */

function resample(x, sr, target) {
  if (sr === target) return x;
  const n = Math.floor((x.length * target) / sr), out = new Float32Array(n), r = sr / target;
  if (r > 1) { // average (cheap low-pass) when going down
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * r), b = Math.min(x.length, Math.floor((i + 1) * r));
      let s = 0; for (let k = a; k < b; k++) s += x[k];
      out[i] = b > a ? s / (b - a) : 0;
    }
  } else {
    for (let i = 0; i < n; i++) { const p = i * r, k = Math.floor(p), f = p - k; out[i] = (x[k] || 0) * (1 - f) + (x[k + 1] || 0) * f; }
  }
  return out;
}

function pct(arr, p) {
  const s = Array.from(arr).sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))] : 0;
}

/**
 * Frame features at 10 ms. Returns { n, db, en, hf, voi, floor, peak }.
 * en: loudness 0..1 relative to this recording; hf: 0..1 (high for s, f, ch, t bursts);
 * voi: 0..1 periodicity (high for vowels, m, n, l).
 */
export function analyze(samples, sampleRate) {
  const SR = 16000;
  const x = resample(samples, sampleRate, SR);
  const hop = SR * HOP_MS / 1000, win = 400; // 25 ms
  const n = Math.max(0, Math.floor((x.length - win) / hop) + 1);
  const db = new Float32Array(n), hf = new Float32Array(n), voi = new Float32Array(n);
  const eL = new Float32Array(n), dL = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    const o = f * hop;
    let e = 0, d = 0, mean = 0;
    for (let i = 0; i < win; i++) mean += x[o + i];
    mean /= win;
    let prev = x[o] - mean;
    for (let i = 0; i < win; i++) { const v = x[o + i] - mean; e += v * v; const dv = v - prev; d += dv * dv; prev = v; }
    db[f] = 10 * Math.log10(e / win + 1e-10);
    eL[f] = e; dL[f] = d;
    // voicing: best normalized autocorrelation for pitch 80–400 Hz on a 20 ms window
    if (e / win > 1e-7) {
      const w = 320; let best = 0;
      for (let lag = 40; lag <= 200; lag += 2) {
        let c = 0, a = 0, b = 0;
        for (let i = 0; i < w; i++) { const p = x[o + i], q = x[o + i + lag] || 0; c += p * q; a += p * p; b += q * q; }
        const r = c / Math.sqrt(a * b + 1e-12);
        if (r > best) best = r;
      }
      voi[f] = Math.max(0, best);
    }
  }
  // high-frequency ratio (≈ 1 − lag-1 autocorrelation) with the background noise subtracted:
  // hiss/white noise would otherwise look like an "s" everywhere
  const quiet = [];
  const q10 = pct(db, 0.1);
  for (let f = 0; f < n; f++) if (db[f] <= q10) quiet.push(f);
  const eN = quiet.length ? quiet.reduce((a, f) => a + eL[f], 0) / quiet.length : 0;
  const dN = quiet.length ? quiet.reduce((a, f) => a + dL[f], 0) / quiet.length : 0;
  for (let f = 0; f < n; f++) {
    const e = eL[f] - eN, d = dL[f] - dN;
    hf[f] = e > eN * 0.5 && e > 1e-9 ? Math.min(1, Math.max(0, d / e) / 2) : Math.min(1, dL[f] / (eL[f] + 1e-9) / 2) * 0.5;
  }
  const peak = pct(db, 0.95);
  const floor = Math.max(pct(db, 0.05), peak - 60); // digital silence (-100 dB) must not squash the scale
  // en: contrast INSIDE speech (vowels ≈ 1, nasals/liquids ≈ .6, fricatives/closures lower), 30 dB span
  // act: activity over the noise floor (silence detection)
  const en = new Float32Array(n), act = new Float32Array(n);
  const span = Math.max(12, peak - floor);
  for (let f = 0; f < n; f++) {
    en[f] = Math.min(1, Math.max(0, (db[f] - (peak - 30)) / 30));
    act[f] = Math.min(1, Math.max(0, (db[f] - floor) / span));
  }
  // dip: how much quieter (dB) this frame is than the loudest frame within ±120 ms. Vowels ≈ 0–5,
  // nasals/liquids ≈ 6–14, closures and pauses > 15. Independent of the overall level of the phrase.
  const dip = new Float32Array(n);
  const R = 12, dq = []; // sliding-window maximum (monotonic deque)
  for (let f = 0, g = 0; f < n; f++) {
    while (g < n && g <= f + R) { while (dq.length && db[dq[dq.length - 1]] <= db[g]) dq.pop(); dq.push(g); g++; }
    while (dq[0] < f - R) dq.shift();
    dip[f] = Math.max(0, db[dq[0]] - db[f]);
  }
  return { n, db, en, act, dip, hf, voi, floor, peak };
}

/* ----------------------------------------------------------------- 2. speech islands */

/** Speech regions [{ s, e }] in frames. A silence must last ≥ minGapMs to split. */
export function speechIslands(F, { minGapMs = 220, minSpeechMs = 70 } = {}) {
  const thr = Math.max(F.floor + 0.22 * (F.peak - F.floor), F.peak - 38);
  F.speechThr = thr;
  const on = new Uint8Array(F.n);
  for (let f = 0; f < F.n; f++) on[f] = F.db[f] > thr ? 1 : 0;
  const isl = [];
  let f = 0;
  while (f < F.n) {
    if (!on[f]) { f++; continue; }
    let e = f; while (e < F.n && on[e]) e++;
    isl.push({ s: f, e }); f = e;
  }
  const gap = minGapMs / HOP_MS, merged = [];
  for (const r of isl) {
    const last = merged[merged.length - 1];
    if (last && r.s - last.e < gap) last.e = r.e; else merged.push({ ...r });
  }
  return merged.filter(r => (r.e - r.s) * HOP_MS >= minSpeechMs);
}

/* ----------------------------------------------------------------- phones → words */

const MEAN = { V: 92, Vs: 118, L: 72, F: 70, S: 78, C: 52 }; // ms at normal speed

function wordsOf(text, lang) {
  const phones = phonesOf(text, lang);
  const words = [];
  let cur = null, lastIdx = -10;
  for (const ph of phones) {
    if (ph.cls === "P") { if (cur) { cur.brk = Math.max(cur.brk, ph.dur >= 300 ? 1 : 0.6); } continue; }
    // a new word starts when there is a non-letter between this phone and the previous one
    const gapText = text.slice(lastIdx + 1, ph.index);
    if (!cur || /[^\p{L}\p{N}']/u.test(gapText)) { cur = { phones: [], brk: 0, index: ph.index }; words.push(cur); }
    cur.phones.push(ph); lastIdx = ph.index;
  }
  for (const w of words) w.exp = w.phones.reduce((s, p) => s + (p.cls === "V" ? (p.stressed ? MEAN.Vs : MEAN.V) : MEAN[p.cls]), 0);
  return words;
}

/* ----------------------------------------------------------------- 4. fine: segmental Viterbi */

const sig = (x) => 1 / (1 + Math.exp(-x));
const lg = (x) => Math.log(Math.max(1e-4, x));

/** Acoustic thresholds (tuned on the QA corpus, see tools/avatar-align). */
export const TUNE = { vDip: 10, vDipW: 2, lDip: 10, lDipW: 2.5, durW: 1, silCost: 0.8 };

function frameScores(F, T = TUNE) {
  const n = F.n, cls = ["V", "L", "F", "S", "C", "SIL"];
  const sc = Object.fromEntries(cls.map(c => [c, new Float64Array(n + 1)])); // prefix sums
  for (let f = 0; f < n; f++) {
    const en = F.en[f], hf = F.hf[f], v = F.voi[f];
    const silent = F.db[f] < F.speechThr ? 1 : 0;
    const quiet = (F.db[f] - F.speechThr) / 4; // > 0 means above the speech threshold
    const dp = F.dip[f];
    const s = {
      V: 0.5 * lg(sig((en - 0.55) / 0.1)) + lg(sig((T.vDip - dp) / T.vDipW)) + 0.8 * lg(sig((v - 0.5) / 0.1)) + 0.6 * lg(sig((0.35 - hf) / 0.08)),
      L: lg(sig((dp - T.lDip) / T.lDipW)) + 0.3 * lg(sig(quiet + 1.5)),
      F: lg(sig((hf - 0.3) / 0.08)) + 0.5 * lg(sig((dp - 3) / 3)),
      S: lg(sig((hf - 0.42) / 0.07)) + 0.4 * lg(sig((dp - 2) / 3)) + 0.4 * lg(sig((0.6 - v) / 0.15)),
      C: -0.8 + 0.5 * lg(sig((dp - 2) / 3)) - 2.5 * silent,
      SIL: lg(sig(-quiet)),
    };
    for (const c of cls) sc[c][f + 1] = sc[c][f] + s[c];
  }
  return sc;
}

/**
 * One segmental Viterbi over the whole recording. To stay fast on long audio, each state is only
 * searched inside a window around where it should be in *speech time* (audio with the silences
 * removed): pauses the text does not show do not shift the window, because they are not speech.
 */
function alignAll(F, sc, islands, words, lang, TU = TUNE) {
  const T = F.n;
  const states = [{ cls: "SIL", lead: true }];
  words.forEach((w, wi) => {
    w.phones.forEach((p, pi) => states.push({ cls: p.cls, ph: p, word: wi, first: pi === 0 }));
    states.push({ cls: "SIL", opt: wi < words.length - 1, tail: wi === words.length - 1 });
  });
  const K = states.length;
  // speech-time map
  const speech = new Uint8Array(T);
  for (const r of islands) for (let f = r.s; f < r.e; f++) speech[f] = 1;
  const S = new Float64Array(T + 1);
  for (let f = 0; f < T; f++) S[f + 1] = S[f] + speech[f];
  const Stot = Math.max(1, S[T]);
  const exp = words.reduce((a, w) => a + w.exp, 0);
  const rate = Math.min(2.2, Math.max(0.45, (Stot * HOP_MS) / Math.max(1, exp)));
  // expected end (frames) of each state, by speech time
  let cumE = 0, f = 0;
  const firstSpeech = islands.length ? islands[0].s : 0, lastSpeech = islands.length ? islands[islands.length - 1].e : T;
  const W = 160; // ±1.6 s
  const del = lang === "en" ? { V: 6, C: 2, L: 4, F: 4, S: 4 } : { V: 7, C: 2.5, L: 5, F: 4, S: 4 };
  for (const st of states) {
    if (st.cls === "SIL") {
      st.mean = 0; st.dmin = 3; st.dmax = st.lead || st.tail ? T : 300;
    } else {
      const m = (st.cls === "V" ? (st.ph.stressed ? MEAN.Vs : MEAN.V) : MEAN[st.cls]) * rate / HOP_MS;
      st.mean = m; st.dmin = Math.max(1, Math.round(m * 0.3)); st.dmax = Math.max(st.dmin + 1, Math.round(m * (st.cls === "V" ? 2.6 : 2)) + 2);
      st.opt = true; st.skip = del[st.cls]; // spelling ≠ pronunciation: a phone may not be there
      cumE += st.ph.stressed ? MEAN.Vs : MEAN[st.cls === "V" ? "V" : st.cls];
    }
    const target = (cumE / Math.max(1, exp)) * Stot;
    while (f < T && S[f + 1] < target) f++;
    st.c = st.lead ? firstSpeech : st.tail ? lastSpeech : f;
    st.lo = st.lead ? 0 : Math.max(0, st.c - W);
    st.hi = st.tail ? T : Math.min(T, st.c + W);
  }
  states[K - 1].lo = Math.max(0, states[K - 1].lo); states[K - 1].hi = T;
  const NEG = -1e18;
  const best = [], bd = [];
  const get = (k, t) => { if (k < 0) return t === 0 ? 0 : NEG; const st = states[k]; return t < st.lo || t > st.hi ? NEG : best[k][t - st.lo]; };
  for (let k = 0; k < K; k++) {
    const st = states[k], P = sc[st.cls], n = st.hi - st.lo + 1;
    const B = new Float64Array(n).fill(NEG), D = new Int32Array(n).fill(-1);
    for (let t = st.lo; t <= st.hi; t++) {
      let v = NEG, dd = -1;
      if (st.opt) { const prev = get(k - 1, t); if (prev > NEG) { v = prev - (st.skip || 0); dd = 0; } }
      const hi = Math.min(st.dmax, t);
      for (let d = st.dmin; d <= hi; d++) {
        const prev = get(k - 1, t - d);
        if (prev === NEG) continue;
        let score = prev + (P[t] - P[t - d]);
        if (st.mean) { const r = Math.log(d / st.mean); score -= TU.durW * r * r; }
        else if (!st.lead && !st.tail) score -= TU.silCost;
        if (score > v) { v = score; dd = d; }
      }
      B[t - st.lo] = v; D[t - st.lo] = dd;
    }
    best.push(B); bd.push(D);
  }
  const segs = new Array(K);
  let t = T;
  for (let k = K - 1; k >= 0; k--) {
    const st = states[k];
    const d = t >= st.lo && t <= st.hi ? Math.max(0, bd[k][t - st.lo]) : 0;
    segs[k] = { ...st, start: (t - d) * HOP_MS, end: t * HOP_MS, skipped: d === 0 };
    t -= d;
  }
  return segs;
}

/* ----------------------------------------------------------------- 5. public API */

/**
 * Aligns `text` (already in spoken form, see spoken.mjs) to an audio buffer.
 * Returns { keys, words:[{ index, t }], phones, islands, rate, ms }.
 * keys use the audio clock (ms from the start of the buffer).
 */
export function alignAudio(samples, sampleRate, text, lang = "es", opts = {}) {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const lead = opts.leadMs ?? 0;
  const F = analyze(samples, sampleRate);
  const islands = speechIslands(F, opts);
  const words = wordsOf(String(text ?? ""), lang);
  const tune = { ...TUNE, ...(opts.tune || {}) };
  const sc = frameScores(F, tune);
  const phones = [], outWords = [];
  if (words.length && islands.length) {
    const segs = alignAll(F, sc, islands, words, lang, tune);
    const seen = new Set();
    for (const sg of segs) {
      if (sg.skipped) continue;
      if (sg.ph) phones.push({ cls: sg.cls, shape: sg.ph.shape, index: sg.ph.index, start: sg.start, end: sg.end });
      if (sg.ph && !seen.has(sg.word)) { seen.add(sg.word); outWords.push({ index: words[sg.word].index, t: sg.start }); }
      if (sg.cls === "SIL" && !sg.lead && !sg.tail && sg.end - sg.start >= 120) phones.push({ cls: "SIL", start: sg.start, end: sg.end });
    }
  }
  phones.sort((a, b) => a.start - b.start);
  const keys = phonesToKeys(phones, F, lead);
  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
  return { keys, words: outWords, phones, islands: islands.map(r => ({ start: r.s * HOP_MS, end: r.e * HOP_MS })), ms: Math.round(t1 - t0), duration: F.n * HOP_MS };
}

function loud(F, a, b) {
  const s = Math.max(0, Math.floor(a / HOP_MS)), e = Math.min(F.n, Math.ceil(b / HOP_MS));
  let m = 0; for (let f = s; f < e; f++) m = Math.max(m, F.en[f]);
  return m;
}

/** Phone segments → renderer keyframes. Mouth opening follows real loudness; silences are rest. */
function phonesToKeys(phones, F, lead) {
  const keys = [{ t: 0, shape: "rest", w: 1, index: 0 }];
  const push = (k) => { k.t = Math.max(0, k.t - lead); const last = keys[keys.length - 1]; if (k.t - last.t < 15) { if (k.w >= last.w) keys[keys.length - 1] = k; } else keys.push(k); };
  let lastEnd = 0;
  for (const p of phones) {
    const mid = (p.start + p.end) / 2;
    if (p.cls !== "SIL" && p.start - lastEnd > 150) {
      // real silence before this phone (between islands): hold rest, open just before the sound
      push({ t: lastEnd + 70, shape: "rest", w: 1, index: p.index ?? 0 });
      push({ t: p.start - 60, shape: "rest", w: 1, index: p.index ?? 0 });
    }
    if (p.cls === "SIL") { push({ t: p.start + 50, shape: "rest", w: 1, index: 0 }); push({ t: p.end - 50, shape: "rest", w: 1, index: 0 }); }
    else if (p.cls === "V") {
      const l = loud(F, p.start, p.end); // quieter vowels open less (unstressed, end of phrase)
      push({ t: mid, shape: p.shape, w: (p.shape === "a" ? 0.9 : 0.85) * (0.72 + 0.28 * l), index: p.index });
    } else if (p.cls === "L") push({ t: mid, shape: "mbp", w: 1, index: p.index });
    else if (p.cls === "F") push({ t: mid, shape: "half", w: 0.9, index: p.index });
    else if (p.cls === "S") push({ t: mid, shape: "s", w: 0.55, index: p.index });
    if (p.cls !== "SIL") lastEnd = Math.max(lastEnd, p.end);
  }
  push({ t: lastEnd + 90, shape: "rest", w: 1, index: 1e9 });
  push({ t: lastEnd + 200, shape: "rest", w: 1, index: 1e9 });
  return keys;
}

/**
 * Audio only (no script): mouth follows syllable nuclei found in the audio. Less precise shapes
 * (it cannot know which vowel), but timing and silences are real. Use when no text is available.
 */
export function audioOnlyKeys(samples, sampleRate) {
  const F = analyze(samples, sampleRate);
  const keys = [{ t: 0, shape: "rest", w: 1, index: 0 }];
  const islands = speechIslands(F, { minGapMs: 150 });
  const cycle = ["a", "e", "o", "e", "i", "a", "u"];
  let c = 0;
  for (const r of islands) {
    keys.push({ t: r.s * HOP_MS - 50, shape: "rest", w: 1, index: 0 });
    for (let f = r.s + 2; f < r.e - 2; f++) {
      const isPeak = F.en[f] > 0.45 && F.en[f] >= F.en[f - 1] && F.en[f] >= F.en[f + 1] && F.en[f] >= F.en[f - 2] && F.en[f] >= F.en[f + 2];
      if (!isPeak) continue;
      const shape = F.hf[f] > 0.45 ? "s" : cycle[c++ % cycle.length];
      const t = f * HOP_MS;
      if (t - keys[keys.length - 1].t >= 70) keys.push({ t, shape, w: 0.6 + 0.35 * F.en[f], index: 0 });
    }
    keys.push({ t: r.e * HOP_MS + 60, shape: "rest", w: 1, index: 0 });
  }
  keys.push({ t: F.n * HOP_MS, shape: "rest", w: 1, index: 0 });
  return keys.filter((k, i) => i === 0 || k.t > keys[i - 1].t);
}
