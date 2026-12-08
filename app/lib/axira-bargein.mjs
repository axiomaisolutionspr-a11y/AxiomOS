// Axira Voice Live: interrumpir a Axira hablando, como a una recepcionista.
// Mientras Axira habla, el micrófono sigue abierto. Lo que capta puede ser:
//  - su propia voz saliendo por la bocina (eco), que se ignora, o
//  - la persona hablando encima, y entonces Axira se calla y la escucha.
// Funciones puras: se prueban sin navegador.

export const normWords = (x) => String(x ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[^a-z0-9ñ ]/g, " ").split(/\s+/).filter(Boolean);

// Palabras con las que la gente corta a alguien: bastan solas para interrumpir.
const STOP = new Set(["para", "espera", "esperate", "detente", "no", "oye", "momento", "axira", "pera", "aguanta", "basta", "wait", "stop", "hold"]);
// Pedirle silencio interrumpe SIEMPRE, aunque Axira esté diciendo la misma palabra.
const QUIET = new Set(["callate", "calla", "callese", "silencio", "shut", "quiet"]);
// Pararla: además de callarse, deja sin hacer lo que estaba esperando el «sí».
const HALT = new Set(["detente", "basta", "stop", "esperate", "aguanta"]);
const FILLER = new Set(["ya", "axira", "por", "favor", "oye", "up", "please", "be"]);

/**
 * ¿Le pidieron que se calle? Se decide con la frase COMPLETA, nunca a mitad de frase:
 * «espérate, mejor dame los de mañana» es una orden, no un «cállate».
 *  - "quiet": se calla; lo que esperaba aprobación sigue esperando.
 *  - "halt":  se calla y lo pendiente queda cancelado.
 *  - null:    no es eso (un «no» siempre pasa a la respuesta normal, que cancela).
 * `saying`: lo que Axira estaba diciendo, para no contar su eco.
 */
export function hushKind(heard, saying = "") {
  const kind = (words) => {
    if (!words.length || !words.every((w) => QUIET.has(w) || HALT.has(w) || FILLER.has(w))) return null;
    if (words.some((w) => HALT.has(w))) return "halt";
    return words.some((w) => QUIET.has(w)) ? "quiet" : null;
  };
  const words = normWords(heard);
  const direct = kind(words);
  if (direct || !saying) return direct;
  const said = new Set(normWords(saying));
  return kind(words.filter((w) => !said.has(w) || QUIET.has(w)));
}

const PAUSE = new Set(["para", "parate", "espera", "momento", "un", "wait", "hold", "on"]);
/** «para», «espera», «un momento» dichos solos para cortarla (donde no hay nada pendiente que cancelar). */
export function isPause(heard) {
  const words = normWords(heard);
  return words.some((w) => PAUSE.has(w) && w !== "un" && w !== "on") && words.every((w) => PAUSE.has(w) || FILLER.has(w));
}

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
  if (words.some((w) => QUIET.has(w))) return true; // «cállate», «silencio»…
  if (words.some((w) => STOP.has(w) && !said.has(w))) return true; // «para», «espera»… que Axira no estaba diciendo
  // Dos o más palabras que Axira no está diciendo, y que no sean la mayoría eco.
  return own.length >= 2 && own.length / words.length >= 0.4;
}

/**
 * Lo que Axira dice en voz alta: corto. El detalle completo queda escrito en pantalla.
 * Corta al final de una oración (un precio como $7.99 no es final de oración).
 */
export function brief(text, max = 260, tail = "") {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  let out = "";
  for (const p of t.match(/.+?(?:[.!?]+(?=\s|$)|$)/g) ?? [t]) { if ((out + p).length > max) break; out += p; }
  if (!out.trim()) out = `${t.slice(0, max).replace(/\s+\S*$/, "")}.`;
  return `${out.trim()}${tail ? ` ${tail}` : ""}`;
}

/**
 * Los pasos de un plan, dichos en voz. Si son muchos se resumen, pero SIEMPRE dice a qué clientes
 * les va a escribir: nadie aprueba un mensaje sin oír para quién es.
 */
export function spokenSteps(steps, summary) {
  if (steps.length <= 2) return `${steps.map((s) => s.label).join(". ")}.`;
  const toClients = steps.filter((s) => s.contactsClient).map((s) => s.label.split(/:\s*[«“]/)[0]);
  return [summary(steps.length), ...toClients.map((x) => `${x}.`)].join(" ");
}

/**
 * ¿Este equipo puede oír a la persona MIENTRAS Axira habla?
 * En iPhone/iPad no (todos sus navegadores usan WebKit): mientras suena la voz el dictado no recibe nada, y un
 * micrófono abierto a la vez puede dejar «sordo» el dictado siguiente (bugs.webkit.org 321436). Ahí se habla por
 * turnos: Axira dice algo corto, termina y escucha; para cortarla, se toca.
 */
export function canHearWhileSpeaking(nav = typeof navigator === "undefined" ? undefined : navigator) {
  const ua = nav?.userAgent ?? "";
  return !(/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (nav?.maxTouchPoints ?? 0) > 1));
}
/** Largo máximo de lo que dice en voz: más corto donde no se le puede interrumpir hablando. */
export const spokenLimit = (nav) => (canHearWhileSpeaking(nav) ? 260 : 140);
