// COPY of the production v1 lip-sync (commit abbbfc1, PR #146), kept only to render before/after comparisons. Not used by the app.
// Axira lip sync: turns text into a timed sequence of mouth shapes (visemes).
// Spanish is written almost as it sounds, so letters map well to mouth shapes.

export const VISEMES = ["rest", "mbp", "slight", "e", "i", "a", "a2", "o", "u", "f"];

const VOWEL = { a: "a", á: "a", à: "a", e: "e", é: "e", è: "e", i: "i", í: "i", o: "o", ó: "o", u: "u", ú: "u", ü: "u" };
const LIP = new Set(["m", "b", "p", "v"]);
const TEETH_LIP = new Set(["f"]);

/** Base durations in milliseconds at speech rate 1.0. */
export const TIMING = { vowel: 105, consonant: 62, lip: 85, space: 35, comma: 200, stop: 340 };

/**
 * Returns [{ v, start, dur, index }] where index is the character position in the text.
 * Consecutive equal shapes are merged; open vowels alternate a/a2 so long "a" sounds look alive.
 */
export function textToVisemes(text, lang = "es") {
  const src = String(text ?? "");
  const out = [];
  let t = 0;
  let aToggle = false;
  const push = (v, dur, index) => {
    const last = out[out.length - 1];
    if (last && last.v === v && v !== "a") { last.dur += dur; }
    else out.push({ v, start: t, dur, index });
    t += dur;
  };
  for (let i = 0; i < src.length; i++) {
    const raw = src[i];
    const c = raw.toLowerCase();
    const next = (src[i + 1] || "").toLowerCase();
    if (c in VOWEL) {
      let v = VOWEL[c];
      if (lang === "en" && c === "e" && /[\s.,!?]/.test(next)) continue; // silent final e
      if (v === "a") { v = aToggle ? "a2" : "a"; aToggle = !aToggle; }
      push(v, TIMING.vowel, i);
    } else if (c === "y") {
      push(/[aeiouáéíóú]/.test(next) ? "slight" : "i", TIMING.consonant, i);
    } else if (c === "h") {
      if (lang === "en") push("slight", TIMING.consonant * 0.6, i);
    } else if (LIP.has(c)) {
      push("mbp", TIMING.lip, i);
    } else if (TEETH_LIP.has(c)) {
      push("f", TIMING.lip, i);
    } else if (c === "w") {
      push("u", TIMING.consonant, i);
    } else if (/[a-zñç]/.test(c)) {
      push("slight", TIMING.consonant, i);
    } else if (/[0-9]/.test(c)) {
      push("e", TIMING.vowel, i); push("slight", TIMING.consonant, i);
    } else if (/[.!?…;:]/.test(c)) {
      push("rest", TIMING.stop, i);
    } else if (c === ",") {
      push("rest", TIMING.comma, i);
    } else if (/\s/.test(c)) {
      push("rest", TIMING.space, i);
    }
  }
  if (out.length && out[out.length - 1].v !== "rest") push("rest", 120, src.length);
  return out;
}

/** Total duration of a timeline in ms. */
export function timelineDuration(timeline) {
  const last = timeline[timeline.length - 1];
  return last ? last.start + last.dur : 0;
}

/** Position (ms) in the timeline where character `index` starts; used to resync on word boundaries. */
export function timeAtChar(timeline, index) {
  let best = 0;
  for (const seg of timeline) { if (seg.index <= index) best = seg.start; else break; }
  return best;
}

/** Viseme active at time `ms`. */
export function visemeAt(timeline, ms) {
  let lo = 0, hi = timeline.length - 1;
  if (hi < 0 || ms < 0) return "rest";
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = timeline[mid];
    if (ms < s.start) hi = mid - 1;
    else if (ms >= s.start + s.dur) lo = mid + 1;
    else return s.v;
  }
  return "rest";
}

/** How open the mouth is for each shape (0..1), used for the glow and voice bars. */
export const OPENNESS = { rest: 0, mbp: 0, slight: 0.3, e: 0.55, i: 0.5, a: 1, a2: 0.9, o: 0.6, u: 0.45, f: 0.25 };
