// Axira Avatar Engine — phonetics: text → timed mouth keyframes with coarticulation.
//
// Real speech does not snap to one mouth shape per letter. The jaw and lips glide from vowel to
// vowel; only some consonants force a shape (M/B/P close the lips, F/V touch the lower lip, S
// narrows). So the timeline holds KEYFRAMES (time, shape, strength) and the renderer interpolates
// between them. Consonants that the face barely shows (t, d, n, l, r, k, g…) add time but no
// keyframe, which is what makes the motion look human instead of mechanical.

import { EN_LEXICON } from "./en-lexicon.mjs";

/** Mouth shapes the renderer knows. "rest" = relaxed, closed. */
export const SHAPES = ["rest", "mbp", "half", "s", "e", "i", "a", "o", "u"];

/** Base durations in ms at speech rate 1.0 (calibrated against typical neural voices). */
export const DUR = { vowel: 92, stressed: 118, lip: 72, f: 70, sib: 78, cons: 52, comma: 190, stop: 330, end: 140 };

const ACCENT = { á: "a", é: "e", í: "i", ó: "o", ú: "u", ü: "u" };
const VOWELS = new Set(["a", "e", "i", "o", "u"]);

/** Spanish letters → phoneme classes. Spanish is written almost as it sounds. */
function spanishPhones(text) {
  const s = text.toLowerCase();
  const out = []; // { cls, shape?, stressed, index }
  for (let i = 0; i < s.length; i++) {
    const c = s[i], n = s[i + 1] || "", p = s[i - 1] || "";
    if (ACCENT[c]) { out.push({ cls: "V", shape: ACCENT[c], stressed: true, index: i }); continue; }
    if (VOWELS.has(c)) {
      if (c === "u" && (p === "q" || (p === "g" && (n === "e" || n === "i")))) continue; // silent u in que/gue
      out.push({ cls: "V", shape: c, stressed: false, index: i }); continue;
    }
    if (c === "y") { out.push(/[aeiouáéíóú]/.test(n) ? { cls: "C", index: i } : { cls: "V", shape: "i", stressed: false, index: i }); continue; }
    if (c === "h") { if (p === "c") continue; continue; } // silent h; "ch" handled at c
    if ("mbpv".includes(c)) { out.push({ cls: "L", index: i }); continue; }
    if (c === "f") { out.push({ cls: "F", index: i }); continue; }
    if (c === "s" || c === "z" || c === "x" || (c === "c" && (n === "e" || n === "i" || n === "é" || n === "í" || n === "h"))) { out.push({ cls: "S", index: i }); continue; }
    if (c === "r" && n === "r") continue;
    if (c === "l" && n === "l") continue;
    if (/[a-zñ]/.test(c)) { out.push({ cls: "C", index: i }); continue; }
    if (/[0-9]/.test(c)) { out.push({ cls: "V", shape: "e", stressed: false, index: i }, { cls: "C", index: i }); continue; }
    if (/[.!?…;:]/.test(c)) { out.push({ cls: "P", dur: DUR.stop, index: i }); continue; }
    if (c === ",") { out.push({ cls: "P", dur: DUR.comma, index: i }); continue; }
  }
  return out;
}

/** English: known words use the pronunciation lexicon; the rest use spelling rules. */
function englishPhones(text) {
  const out = [];
  const re = /[\p{L}']+|[^\p{L}']+/gu;
  let m;
  while ((m = re.exec(text))) {
    const tok = m[0], at = m.index;
    const say = /\p{L}/u.test(tok) ? EN_LEXICON[tok.toLowerCase()] : undefined;
    if (say !== undefined) {
      // respelling read with Spanish rules; every phone points at the word's own characters
      for (const ph of spanishPhones(say)) out.push({ ...ph, index: at + Math.min(tok.length - 1, Math.round((ph.index / Math.max(1, say.length)) * tok.length)) });
    } else {
      for (const ph of englishSpelling(tok)) out.push({ ...ph, index: at + ph.index });
    }
  }
  return out;
}

/** English spelling rules (unknown words); good enough for mouth shapes. */
function englishSpelling(text) {
  const s = text.toLowerCase();
  const out = [];
  const V = (shape, i, stressed = false) => out.push({ cls: "V", shape, stressed, index: i });
  for (let i = 0; i < s.length; i++) {
    const c = s[i], n = s[i + 1] || "", n2 = s[i + 2] || "", p = s[i - 1] || "";
    const two = c + n;
    if (/[a-z]/.test(c)) {
      if (two === "th") { out.push({ cls: "C", index: i }); i++; continue; }
      if (two === "sh" || two === "ch") { out.push({ cls: "S", index: i }); i++; continue; }
      if (two === "ph") { out.push({ cls: "F", index: i }); i++; continue; }
      if (two === "oo") { V("u", i, true); i++; continue; }
      if (two === "ee" || two === "ea") { V("i", i, true); i++; continue; }
      if (two === "ou" || two === "ow") { V("a", i, true); out.push({ cls: "V", shape: "u", stressed: false, index: i + 1 }); i++; continue; }
      if (two === "ai" || two === "ay") { V("e", i, true); i++; continue; }
      if (two === "oa") { V("o", i, true); i++; continue; }
      // silent final e ("name", "time"), but not in short words ("the", "be", "he", "we", "me")
      if (c === "e" && !/[a-z]/.test(n) && /[a-z]/.test(p) && /[a-z]{3}$/.test(s.slice(Math.max(0, i - 3), i)) && !/e$/.test(s.slice(0, i))) continue;
      if (c === "y") { if (/[aeiou]/.test(n)) out.push({ cls: "C", index: i }); else V("i", i); continue; }
      if (c === "w") { V("u", i); continue; }
      if (c === "h") continue;
      if (VOWELS.has(c)) { V(c === "a" && /[^aeiou]/.test(n) && n2 === "e" ? "e" : c, i); continue; }
      if ("mbp".includes(c)) { out.push({ cls: "L", index: i }); continue; }
      if (c === "f" || c === "v") { out.push({ cls: "F", index: i }); continue; }
      if ("szcx".includes(c) && !(c === "c" && /[aou]/.test(n))) { out.push({ cls: "S", index: i }); continue; }
      out.push({ cls: "C", index: i });
      continue;
    }
    if (/[0-9]/.test(c)) { V("e", i); out.push({ cls: "C", index: i }); continue; }
    if (/[.!?…;:]/.test(c)) { out.push({ cls: "P", dur: DUR.stop, index: i }); continue; }
    if (c === ",") { out.push({ cls: "P", dur: DUR.comma, index: i }); continue; }
  }
  return out;
}

/** Phoneme classes of a text: { cls: V|L|F|S|C|P, shape?, stressed?, index, dur? }. Used by the audio aligner. */
export function phonesOf(text, lang = "es") {
  return lang === "en" ? englishPhones(String(text ?? "")) : spanishPhones(String(text ?? ""));
}

/**
 * Builds keyframes { t, shape, w, index } in ms at rate 1.0.
 * - Vowels: keyframe at the vowel's center with full strength.
 * - M/B/P: lips must close: keyframe "mbp" strength 1.
 * - F/V(en): "half" (lower lip near teeth).
 * - S/Z/CH/SH: "s" with partial strength (the vowel around it still shows).
 * - Other consonants: no keyframe; they only take time (coarticulation).
 * - Pauses: the mouth relaxes to "rest" and holds.
 */
export function buildKeyframes(text, lang = "es") {
  const phones = lang === "en" ? englishPhones(String(text ?? "")) : spanishPhones(String(text ?? ""));
  const keys = [{ t: 0, shape: "rest", w: 1, index: 0 }];
  let t = 40; // the voice needs a moment to open the mouth
  for (const ph of phones) {
    if (ph.cls === "V") {
      const d = ph.stressed ? DUR.stressed : DUR.vowel;
      keys.push({ t: t + d * 0.45, shape: ph.shape, w: ph.shape === "a" ? 0.9 : 0.85, index: ph.index });
      t += d;
    } else if (ph.cls === "L") {
      keys.push({ t: t + DUR.lip * 0.5, shape: "mbp", w: 1, index: ph.index });
      t += DUR.lip;
    } else if (ph.cls === "F") {
      keys.push({ t: t + DUR.f * 0.5, shape: "half", w: 0.9, index: ph.index });
      t += DUR.f;
    } else if (ph.cls === "S") {
      keys.push({ t: t + DUR.sib * 0.5, shape: "s", w: 0.55, index: ph.index });
      t += DUR.sib;
    } else if (ph.cls === "C") {
      t += DUR.cons;
    } else if (ph.cls === "P") {
      keys.push({ t: t + 60, shape: "rest", w: 1, index: ph.index });
      t += ph.dur;
      keys.push({ t: t - 30, shape: "rest", w: 1, index: ph.index });
    }
  }
  keys.push({ t: t + DUR.end, shape: "rest", w: 1, index: String(text ?? "").length });
  // drop keyframes that collide (closer than 20 ms) keeping the stronger one
  const clean = [];
  for (const k of keys) {
    const last = clean[clean.length - 1];
    if (last && k.t - last.t < 20) { if (k.w > last.w) clean[clean.length - 1] = k; }
    else clean.push(k);
  }
  return clean;
}

export function keyframesDuration(keys) {
  return keys.length ? keys[keys.length - 1].t : 0;
}

/** Time (ms) at which the character `index` is reached; used to resync on word boundaries. */
export function timeAtIndex(keys, index) {
  let lo = null, hi = null;
  for (const k of keys) {
    if (k.index <= index) lo = k; else { hi = k; break; }
  }
  if (!lo) return 0;
  if (!hi || hi.index === lo.index) return lo.t;
  // a word starts slightly before its first vowel keyframe
  return Math.max(lo.t, hi.t - 45);
}

const smooth = (x) => x * x * (3 - 2 * x);

/**
 * Shape weights at time `ms` (interpolated between neighbouring keyframes).
 * Returns { shape: weight } with weights summing to 1 (rest gets the remainder).
 */
export function weightsAt(keys, ms) {
  const out = { rest: 1 };
  if (!keys.length || ms <= keys[0].t || ms >= keys[keys.length - 1].t) return out;
  let lo = 0, hi = keys.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (keys[mid].t <= ms) lo = mid; else hi = mid; }
  const a = keys[lo], b = keys[hi];
  const x = smooth(Math.min(1, Math.max(0, (ms - a.t) / Math.max(1, b.t - a.t))));
  const add = (shape, w) => { if (w > 0) out[shape] = (out[shape] || 0) + w; };
  out.rest = 0;
  add(a.shape, a.w * (1 - x));
  add(b.shape, b.w * x);
  const used = Object.values(out).reduce((s, v) => s + v, 0);
  out.rest = (out.rest || 0) + Math.max(0, 1 - used);
  return out;
}

/** How open the mouth looks for each shape (0..1); drives the glow/bars only. */
export const OPENNESS = { rest: 0, mbp: 0, half: 0.3, s: 0.35, e: 0.55, i: 0.5, a: 0.95, o: 0.6, u: 0.45 };
