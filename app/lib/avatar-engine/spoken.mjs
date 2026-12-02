// Axira Avatar Engine — spoken form of a text.
//
// The mouth must follow what is actually SAID, not what is written. "$17.95", "787-450-3679" or
// "PN-4521A" are read as many syllables, and a letter-based lip sync moves the mouth wrong for them.
// toSpoken() rewrites numbers, prices, phone numbers, percentages and part numbers into words, and
// keeps a map from every spoken character back to the original character (so word events coming
// from the voice engine, which point into the original text, still line up).
//
// The same spoken text should be sent to the voice engine, so voice and mouth read the same words.

const ES_U = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve"];
const ES_T = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const ES_H = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];
const EN_U = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const EN_T = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function es999(n) {
  if (n < 30) return ES_U[n];
  if (n < 100) { const t = Math.floor(n / 10), u = n % 10; return ES_T[t] + (u ? " y " + ES_U[u] : ""); }
  if (n === 100) return "cien";
  const h = Math.floor(n / 100), r = n % 100;
  return ES_H[h] + (r ? " " + es999(r) : "");
}
/** "uno" before a noun: veintiún, treinta y un, un. */
const apocope = (w) => w.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un");
/** Spanish cardinal (0 … 999 999 999). */
export function numberEs(n) {
  n = Math.floor(Math.abs(n));
  if (n < 1000) return es999(n);
  if (n < 1e6) {
    const k = Math.floor(n / 1000), r = n % 1000;
    return (k === 1 ? "mil" : apocope(es999(k)) + " mil") + (r ? " " + es999(r) : "");
  }
  const m = Math.floor(n / 1e6), r = n % 1e6;
  return (m === 1 ? "un millón" : apocope(numberEs(m)) + " millones") + (r ? " " + numberEs(r) : "");
}
function en999(n) {
  if (n < 20) return EN_U[n];
  if (n < 100) { const t = Math.floor(n / 10), u = n % 10; return EN_T[t] + (u ? "-" + EN_U[u] : ""); }
  const h = Math.floor(n / 100), r = n % 100;
  return EN_U[h] + " hundred" + (r ? " " + en999(r) : "");
}
/** English cardinal (0 … 999 999 999). */
export function numberEn(n) {
  n = Math.floor(Math.abs(n));
  if (n < 1000) return en999(n);
  if (n < 1e6) { const k = Math.floor(n / 1000), r = n % 1000; return en999(k) + " thousand" + (r ? " " + en999(r) : ""); }
  const m = Math.floor(n / 1e6), r = n % 1e6;
  return en999(m) + " million" + (r ? " " + numberEn(r) : "");
}

const num = (n, lang) => (lang === "en" ? numberEn(n) : numberEs(n));
const digit = (d, lang) => (lang === "en" ? (d === "0" ? "zero" : EN_U[+d]) : ES_U[+d]);
const LETTER_ES = { a: "a", b: "be", c: "ce", d: "de", e: "e", f: "efe", g: "ge", h: "hache", i: "i", j: "jota", k: "ka", l: "ele", m: "eme", n: "ene", ñ: "eñe", o: "o", p: "pe", q: "cu", r: "erre", s: "ese", t: "te", u: "u", v: "ve", w: "doble ve", x: "equis", y: "ye", z: "zeta" };
const LETTER_EN = { a: "ay", b: "bee", c: "see", d: "dee", e: "ee", f: "eff", g: "gee", h: "aitch", i: "eye", j: "jay", k: "kay", l: "el", m: "em", n: "en", o: "oh", p: "pee", q: "cue", r: "ar", s: "ess", t: "tee", u: "you", v: "vee", w: "double you", x: "ex", y: "why", z: "zee" };
/** Capitalized words that are pronounced as a word, not letter by letter. */
export const SAID_AS_WORD = new Set(["IVU", "OSHA", "NASA", "FEMA", "LUMA", "OK", "PIN", "WIFI", "COVID", "SAT", "ASAP", "FAQ"]);
const letter = (c, lang) => ((lang === "en" ? LETTER_EN : LETTER_ES)[c.toLowerCase()] || c);

/** Each rule: regex + function(match, lang) → spoken string. Order matters (most specific first). */
const RULES = [
  // phone numbers: 787-450-3679, (787) 450 3679, +1 787 450 3679 → digit by digit, groups with commas
  [/(?:\+?1[\s.-]?)?\(?(\d{3})\)?[\s.-]?(\d{3})[\s.-](\d{4})\b/g, (m, lang) => {
    const g = m.replace(/^\+?1[\s.-]?(?=\(?\d{3})/, "").match(/\d+/g) || [];
    return g.map(x => [...x].map(d => digit(d, lang)).join(" ")).join(", ");
  }],
  // prices: $17.95, $1,250, 17.95 dólares
  [/\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?/g, (m, lang) => {
    const [, ip, cp] = m.match(/\$\s?([\d,]+)(?:\.(\d{1,2}))?/);
    const i = +ip.replace(/,/g, ""), c = cp ? +(cp.length === 1 ? cp + "0" : cp) : 0;
    if (lang === "en") return num(i, lang) + (i === 1 ? " dollar" : " dollars") + (c ? " and " + num(c, lang) + (c === 1 ? " cent" : " cents") : "");
    return (i === 1 ? "un dólar" : apocope(num(i, lang)) + " dólares") + (c ? " con " + num(c, lang) + (c === 1 ? " centavo" : " centavos") : "");
  }],
  // percentages
  [/(\d+(?:[.,]\d+)?)\s?%/g, (m, lang) => {
    const [a, b] = m.replace("%", "").trim().split(/[.,]/);
    const head = num(+a, lang) + (b ? (lang === "en" ? " point " : " punto ") + [...b].map(d => digit(d, lang)).join(" ") : "");
    return head + (lang === "en" ? " percent" : " por ciento");
  }],
  // part numbers / codes with letters and digits mixed (PN-4521A, X7, AB12-C): spell everything
  [/\b(?=[A-Za-z0-9-]*\d)(?=[A-Za-z0-9-]*[A-Za-z])[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*\b/g, (m, lang) =>
    [...m.replace(/-/g, " ")].map(c => (c === " " ? "," : /\d/.test(c) ? digit(c, lang) : letter(c, lang))).join(" ").replace(/ ,/g, ",")],
  // acronyms in capitals are spelled ("ATH" → "a te hache", "CRM" → "ce erre eme"),
  // except the ones said as a word (IVU, OSHA, NASA…)
  [/\b[A-ZÑ]{2,5}\b/g, (m, lang) => (SAID_AS_WORD.has(m) ? m : [...m].map(c => letter(c, lang)).join(" "))],
  // decimals
  [/\b\d+(?:\.\d+|,(?!\d{3}\b)\d+)\b/g, (m, lang) => { const [a, b] = m.split(/[.,]/); return num(+a, lang) + (lang === "en" ? " point " : " punto ") + [...b].map(d => digit(d, lang)).join(" "); }],
  // thousands with commas, plain integers (long digit strings are read digit by digit)
  [/\b\d{1,3}(?:,\d{3})+\b|\b\d+\b/g, (m, lang) => {
    const d = m.replace(/,/g, "");
    if (d.length > 9 || (d.length > 4 && d[0] === "0")) return [...d].map(x => digit(x, lang)).join(" ");
    return num(+d, lang);
  }],
];

/**
 * Returns { text, map } where text is what is spoken and map[k] = index in the original text of
 * spoken character k (map has text.length + 1 entries; the last one maps to the original length).
 */
export function toSpoken(input, lang = "es") {
  const src = String(input ?? "");
  // collect non-overlapping matches, earlier rules win
  const spans = [];
  for (const [re, fn] of RULES) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(src))) {
      const s = m.index, e = s + m[0].length;
      if (!m[0].length) { re.lastIndex++; continue; }
      if (spans.some(x => s < x.e && e > x.s)) continue;
      spans.push({ s, e, out: fn(m[0], lang) });
    }
  }
  spans.sort((a, b) => a.s - b.s);
  let text = "", map = [], pos = 0;
  const copy = (from, to) => { for (let i = from; i < to; i++) { text += src[i]; map.push(i); } };
  for (const sp of spans) {
    copy(pos, sp.s);
    for (let k = 0; k < sp.out.length; k++) { text += sp.out[k]; map.push(sp.s + Math.min(sp.e - sp.s - 1, Math.floor((k / sp.out.length) * (sp.e - sp.s)))); }
    pos = sp.e;
  }
  copy(pos, src.length);
  map.push(src.length);
  return { text, map };
}

/** Index in the spoken text that corresponds to original index `i` (first spoken char at or after it). */
export function spokenIndexOf(map, i) {
  for (let k = 0; k < map.length; k++) if (map[k] >= i) return k;
  return map.length - 1;
}
