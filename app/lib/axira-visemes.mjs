// Axira lip sync: turns text into a timed sequence of mouth shapes (visemes).
// Spanish is written almost as it sounds, so letters map well to mouth shapes.

export const VISEMES = ["rest", "mbp", "slight", "e", "i", "a", "a2", "o", "u", "f"];

const VOWEL = { a: "a", á: "a", à: "a", e: "e", é: "e", è: "e", i: "i", í: "i", o: "o", ó: "o", u: "u", ú: "u", ü: "u" };
const LIP = new Set(["m", "b", "p", "v"]);
const TEETH_LIP = new Set(["f"]);

/** Base durations in milliseconds at speech rate 1.0.
 *  Medidas con la voz real de Axira (grabación de dicción del 7-dic-2026, 8.7 min): ~7.7 vocales por segundo,
 *  vocal ≈ 1.3 × consonante, las palabras van pegadas (no cierra la boca entre palabras) y ~460 ms entre frases. */
export const TIMING = { vowel: 78, consonant: 55, lip: 62, space: 0, comma: 190, stop: 420 };
const STRESSED = new Set(["á", "é", "í", "ó", "ú"]);

/** Español: duración de cada tipo de sonido (ms), medida sonido por sonido en la grabación de dicción de Axira
 *  (48 frases alineadas letra por letra con scripts/axira-diccion-alinear.py; mediana de cada tipo).
 *  Con esta tabla el error medio al ubicar cada sonido bajó de 55 a 50 ms en frases que no se usaron para medir.
 *  Ojo: la "rr" salió igual que la "r" (la alineación no separa bien las dos letras); es el dato menos fiable. */
export const TIMING_ES = {
  vocal: 61, vocalTonica: 81, labial: 40, f: 60, ch: 102, llY: 101, rr: 41, r: 41, enie: 71, s: 61, nL: 41, tD: 40, kGJ: 60,
  /** Entre palabras: pausa mínima sin cerrar la boca. */
  space: 20,
};
function durEs(c, prev, next) {
  if (c in VOWEL) return STRESSED.has(c) ? TIMING_ES.vocalTonica : TIMING_ES.vocal;
  if (LIP.has(c)) return TIMING_ES.labial;
  if (c === "f") return TIMING_ES.f;
  if (c === "c" && next === "h") return TIMING_ES.ch;
  if ((c === "l" && next === "l") || c === "y") return TIMING_ES.llY;
  if (c === "r") return next === "r" || prev === " " || prev === "" ? TIMING_ES.rr : TIMING_ES.r;
  if (c === "ñ") return TIMING_ES.enie;
  if ("szx".includes(c) || (c === "c" && /[eéií]/.test(next))) return c === "x" ? TIMING_ES.s + TIMING_ES.kGJ : TIMING_ES.s;
  if (c === "n" || c === "l") return TIMING_ES.nL;
  if (c === "t" || c === "d") return TIMING_ES.tD;
  return TIMING_ES.kGJ;
}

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
  const lower = src.toLowerCase();
  for (let i = 0; i < src.length; i++) {
    const c = lower[i];
    const prev = lower[i - 1] || "";
    const next = lower[i + 1] || "";
    if (lang === "es") {
      // Dicción del español: la "u" de que/qui/gue/gui no suena; ch, ll y rr son un solo sonido; x = ks.
      if (c === "u" && (prev === "q" || (prev === "g" && /[eéií]/.test(next)))) continue;
      if ((c === "h" && prev === "c") || (c === "l" && prev === "l") || (c === "r" && prev === "r") || c === "h") continue;
      if (/\s/.test(c)) { const last = out[out.length - 1]; if (last) { last.dur += TIMING_ES.space; t += TIMING_ES.space; } continue; }
      if (c in VOWEL) {
        let v = VOWEL[c];
        if (v === "a") { v = aToggle ? "a2" : "a"; aToggle = !aToggle; }
        push(v, durEs(c, prev, next), i); continue;
      }
      if (/[a-zñç]/.test(c)) {
        const v = LIP.has(c) ? "mbp" : c === "f" ? "f" : c === "w" ? "u" : c === "y" && !/[aeiouáéíóú]/.test(next) ? "i" : "slight";
        push(v, durEs(c, prev, next), i); continue;
      }
    }
    if (c in VOWEL) {
      let v = VOWEL[c];
      if (lang === "en" && c === "e" && /[\s.,!?]/.test(next)) continue; // silent final e
      if (v === "a") { v = aToggle ? "a2" : "a"; aToggle = !aToggle; }
      push(v, TIMING.vowel * (STRESSED.has(c) ? 1.3 : 1), i);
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
      // Entre palabras la boca no se cierra (en español las palabras se enlazan); solo una pausa mínima.
      if (TIMING.space > 0) push("rest", TIMING.space, i);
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
