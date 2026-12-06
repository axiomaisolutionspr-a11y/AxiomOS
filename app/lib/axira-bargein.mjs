// Axira Voice Live: interrumpir a Axira hablando, como a una recepcionista.
// Mientras Axira habla, el micrófono sigue abierto. Lo que capta puede ser:
//  - su propia voz saliendo por la bocina (eco), que se ignora, o
//  - la persona hablando encima, y entonces Axira se calla y la escucha.
// Funciones puras: se prueban sin navegador.

export const normWords = (x) => String(x ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[^a-z0-9ñ ]/g, " ").split(/\s+/).filter(Boolean);

// Palabras con las que la gente corta a alguien: bastan solas para interrumpir.
const STOP = new Set(["para", "espera", "esperate", "detente", "no", "oye", "momento", "axira", "pera", "aguanta", "wait", "stop", "hold"]);

/** Lo que dijo la persona: quita las palabras que son eco de lo que Axira está diciendo. */
export function userPart(heard, saying) {
  const said = new Set(normWords(saying));
  const words = normWords(heard);
  // El eco llega como un tramo de palabras de Axira; lo de la persona son las palabras que ella no dijo.
  const firstOwn = words.findIndex((w) => !said.has(w));
  if (firstOwn < 0) return "";
  return words.slice(firstOwn).join(" ");
}

/** ¿La persona habló encima de Axira? (no basta con que el micrófono oiga a Axira) */
export function shouldBargeIn(heard, saying) {
  const words = normWords(heard);
  if (!words.length) return false;
  const said = new Set(normWords(saying));
  const own = words.filter((w) => !said.has(w));
  if (words.some((w) => STOP.has(w) && !said.has(w))) return true; // «para», «espera»… que Axira no estaba diciendo
  // Dos o más palabras que Axira no está diciendo, y que no sean la mayoría eco.
  return own.length >= 2 && own.length / words.length >= 0.4;
}
