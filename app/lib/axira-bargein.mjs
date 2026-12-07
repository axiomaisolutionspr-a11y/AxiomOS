// Axira Voice Live: interrumpir a Axira hablando, como a una recepcionista.
// Mientras Axira habla o trabaja, el micrófono sigue abierto. Lo que capta puede ser:
//  - su propia voz saliendo por la bocina (eco), que se ignora, o
//  - la persona hablando encima, y entonces Axira se calla y la escucha.
// Funciones puras: se prueban sin navegador.

export const normWords = (x) => String(x ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[^a-z0-9ñ ]/g, " ").split(/\s+/).filter(Boolean);

// Palabras con las que la gente corta a alguien: bastan solas para interrumpir.
const STOP = new Set(["para", "espera", "esperate", "detente", "no", "oye", "momento", "axira", "pera", "aguanta", "callate", "cancela", "olvidalo", "wait", "stop", "hold"]);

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
  if (!own.length) return false;                                   // todo es eco
  if (own.some((w) => STOP.has(w))) return true;                   // «para», «espera»… que Axira no estaba diciendo
  if (!said.size) return own.join("").length >= 3;                 // Axira está callada (pensando): cualquier palabra cuenta
  // Una sola palabra suelta que Axira no dijo («cancela», «mañana») también la calla.
  if (words.length <= 2) return own.some((w) => w.length >= 4);
  // Con más palabras: que una buena parte no sea eco (una palabra mal oída del eco no basta).
  return own.length >= 2 && own.length / words.length >= 0.3;
}

const SEARCH = /\b(busca|buscar|encuentra|quien|quienes|cual|cuales|donde|cuando|cuantos|cuantas|agenda|citas?|mensajes?|lista|dime|muestrame|ensename)\b/;
const THINK = /\b(recomienda|recomiendas|sugiere|sugieres|seguimiento|prioridad|organiza|organizar|plan|resumen|analiza|revisa|que hago)\b/;

/**
 * Frase para que la persona sepa que Axira la oyó y está trabajando (en vez de quedarse callada).
 * step 0 = primera frase (según lo que pidió), 1 y 2 = «sigo en eso», después nada para no cansar.
 */
export function workingPhrase(request, step = 0, lang = "es") {
  const r = normWords(request).join(" ");
  if (lang === "en") {
    if (step === 0) return SEARCH.test(r) ? "Let me look that up in the CRM." : "I'm working on what you asked.";
    return ["", "Still on it, almost there.", "Still looking, just a moment more."][step] || null;
  }
  if (step === 0) {
    if (THINK.test(r)) return "Dame un momento, estoy revisando tus clientes.";
    if (SEARCH.test(r)) return "Déjame buscarlo en el CRM.";
    return "Estoy trabajando en lo que pediste.";
  }
  return ["", "Sigo en eso, ya casi.", "Todavía estoy buscando, un momentito más."][step] || null;
}
