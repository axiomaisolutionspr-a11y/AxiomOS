// Helpers for Axira's live voice: what she says out loud and which browser voice she uses.
// Pure functions so they can be tested without a browser.

/** Turns an answer into text that sounds natural when read aloud. */
export function speakableText(text, maxChars = 600) {
  let t = String(text ?? "");
  t = t.replace(/```[\s\S]*?```/g, " ");
  t = t.replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, "$1");
  t = t.replace(/https?:\/\/(www\.)?([^\s/]+)[^\s]*/gi, "$2");
  t = t.replace(/\(\s*(?:[MKC]\d{1,3}\s*,?\s*)+\)/g, "");
  t = t.replace(/\b[MKC]\d{1,3}\b/g, "");
  t = t.replace(/[*_#>`~|]+/g, " ");
  t = t.replace(/^\s*[-•]\s+/gm, "");
  t = t.replace(/\p{Extended_Pictographic}/gu, "");
  t = t.replace(/\s*\n+\s*/g, ". ").replace(/\.\s*\./g, ".");
  t = t.replace(/\s{2,}/g, " ").replace(/\s+([.,;:?!])/g, "$1").trim();
  if (t.length > maxChars) {
    const cut = t.slice(0, maxChars);
    const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
    t = (end > maxChars * 0.5 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, "") + "…").trim();
  }
  return t;
}

// Karina (es-PR) es la voz oficial de Axira: viene gratis en Microsoft Edge ("Microsoft Karina Online (Natural) - Spanish (Puerto Rico)").
const PREFERRED_ES = ["karina", "paulina", "paloma", "dalia", "monica", "mónica", "sabina", "elvira", "helena", "lupe", "penélope", "penelope", "google español de estados unidos", "google español"];
const PREFERRED_EN = ["jenny", "aria", "samantha", "ava", "allison", "google us english", "zira"];
const MALE = ["jorge", "diego", "carlos", "juan", "enrique", "pablo", "alvaro", "álvaro", "raul", "raúl", "david", "mark", "guy", "daniel", "fred", "alex", "tom"];

/** Picks a female voice in the right language when the browser has one. */
export function pickVoice(voices, language = "es") {
  const list = Array.isArray(voices) ? voices.filter(v => v && typeof v.lang === "string") : [];
  const prefix = language === "en" ? "en" : "es";
  const regional = language === "en" ? ["en-us", "en-gb"] : ["es-pr", "es-us", "es-mx", "es-419", "es-es"];
  const inLang = list.filter(v => v.lang.toLowerCase().replace("_", "-").startsWith(prefix));
  if (!inLang.length) return null;
  const name = v => String(v.name || "").toLowerCase();
  const preferred = language === "en" ? PREFERRED_EN : PREFERRED_ES;
  const score = v => {
    let s = 0;
    const n = name(v);
    const idx = preferred.findIndex(p => n.includes(p));
    if (idx >= 0) s += 100 - idx;
    if (language !== "en" && n.includes("karina")) s += 200; // siempre gana si el navegador la tiene
    if (/female|mujer|femenin/.test(n)) s += 40;
    if (MALE.some(m => n.includes(m))) s -= 80;
    const r = regional.indexOf(v.lang.toLowerCase().replace("_", "-"));
    if (r >= 0) s += 20 - r * 3;
    if (/natural|neural|online|premium|enhanced/.test(n)) s += 15;
    if (v.localService) s += 2;
    return s;
  };
  return [...inLang].sort((a, b) => score(b) - score(a))[0];
}

/** Short spoken version of an Axira Asiste answer for the owner. */
export function adviceToSpeech(advice) {
  if (!advice || typeof advice !== "object") return "";
  const parts = [];
  if (advice.resumen) parts.push(String(advice.resumen));
  const recs = Array.isArray(advice.recomendaciones) ? advice.recomendaciones.slice(0, 2) : [];
  if (recs.length) parts.push("Te recomiendo: " + recs.map(r => String(r?.accion || "").replace(/[.\s]+$/, "")).filter(Boolean).join(". Y también, ") + ".");
  return parts.join(" ");
}
