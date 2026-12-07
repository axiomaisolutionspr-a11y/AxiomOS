// Turnos de conversación por voz de Axira: interrumpirla hablando y saber cuándo terminó la persona.
// Funciones puras (sin navegador) para poder probarlas.

/** Pausa (ms) sin palabras nuevas que se toma como "terminé de hablar". */
export const END_OF_TURN_MS = 1300;

// Palabras que detienen a Axira aunque sean una sola.
const STOP_WORDS = new Set(["para", "espera", "esperate", "esperame", "axira", "oye", "alto", "detente", "callate", "stop", "wait", "hold", "hey"]);

export function words(text) {
  return String(text ?? "")
    .toLowerCase()
    .normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/).filter(Boolean);
}

/**
 * ¿Lo que oyó el micrófono es la propia voz de Axira saliendo por las bocinas?
 * Se considera eco si casi todas las palabras oídas están en lo que ella está diciendo.
 */
export function isEcho(heard, spoken) {
  const h = words(heard);
  if (h.length === 0) return true;
  const said = new Set(words(spoken));
  if (said.size === 0) return false;
  const own = h.filter(w => said.has(w)).length;
  return own / h.length >= 0.75;
}

/** Palabras oídas que NO salen de lo que Axira está diciendo. */
export function foreignWords(heard, spoken) {
  const said = new Set(words(spoken));
  return words(heard).filter(w => !said.has(w));
}

/**
 * ¿Hay que callar a Axira? Sí cuando la persona dijo algo propio: dos palabras que no son eco,
 * o una palabra de alto ("espera", "Axira", "para"...).
 */
export function shouldBargeIn(heard, spoken) {
  if (isEcho(heard, spoken)) return false;
  const foreign = foreignWords(heard, spoken);
  return foreign.length >= 2 || foreign.some(w => STOP_WORDS.has(w));
}

/**
 * Une lo que dijo la persona a partir de los segmentos del reconocimiento.
 * Cada segmento: { text, echo }. Los marcados como eco (su propia voz) se descartan.
 */
export function userTranscript(segments) {
  return (segments || []).filter(s => s && !s.echo).map(s => String(s.text || "").trim()).filter(Boolean).join(" ").replace(/\s{2,}/g, " ").trim();
}
