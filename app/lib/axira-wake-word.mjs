// «Hey Axira»: reconoce la frase de activación dentro de lo que transcribe el navegador.
// Sin IA ni servidor: solo compara texto. El reconocedor de voz suele escribir «Axira» de muchas formas
// («a sira», «aksira», «axyra», «achira»...), así que se aceptan las variantes comunes.

export const WAKE_STORAGE_KEY = "axira-hey-axira";
export const WAKE_REPLY = { es: "Sí, dime. ¿En qué te puedo ayudar?", en: "Yes? How can I help you?" };

/** minúsculas, sin acentos ni signos */
export function normalize(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9ñ\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Saludos que pueden ir antes del nombre.
const CALLS = ["hey", "hei", "hay", "ey", "eh", "ei", "oye", "oiga", "hola", "ok", "okay", "ah", "a", "e", "y"];
// Cómo suele salir «Axira» escrito por el reconocedor (ya normalizado). Pueden ser una o dos palabras.
const NAMES = [
  "axira", "axyra", "aksira", "acsira", "asira", "assira", "achira", "ashira", "axera", "axiro", "axida", "axila",
  "a xira", "a sira", "a shira", "a chira", "ak sira", "ax ira", "aks ira", "asi ra", "a ksira", "ac sira", "x ira",
  "zira", "xira", "sira", "shira", "kira",
];
// Nombres que solo cuentan si van con saludo delante (si no, saltaría con palabras comunes como «sira» o «axila»).
const NEEDS_CALL = new Set(["zira", "xira", "sira", "shira", "kira", "axila", "axida", "axiro", "asira", "a sira"]);

const NAME_RE = NAMES.slice().sort((a, b) => b.length - a.length).map(n => n.replace(/ /g, " ?")).join("|");
const WITH_CALL = new RegExp(`(?:^|\\s)(?:${CALLS.join("|")}) ?(${NAME_RE})(?:\\s|$)`);
const ALONE = new RegExp(`^(${NAME_RE})(?:\\s|$)`);

/**
 * ¿Lo dicho contiene «Hey Axira»? Devuelve lo que se dijo después (la pregunta, si la hizo de corrido).
 * @param {string} transcript
 * @returns {{ woke: boolean, rest: string }}
 */
export function detectWake(transcript) {
  const t = normalize(transcript);
  if (!t) return { woke: false, rest: "" };
  let m = WITH_CALL.exec(t);
  let end = -1;
  if (m) end = m.index + m[0].length;
  else {
    // Solo «Axira» al principio, sin saludo: vale si es un nombre inconfundible.
    m = ALONE.exec(t);
    if (m && !NEEDS_CALL.has(m[1].replace(/ /g, " "))) end = m[0].length;
  }
  if (end < 0) return { woke: false, rest: "" };
  // La pregunta se toma del texto original (con acentos) para que Axira la entienda mejor.
  const words = String(transcript).trim().split(/\s+/);
  const consumed = t.slice(0, end).trim().split(" ").filter(Boolean).length;
  const rest = words.slice(consumed).join(" ").replace(/^[\s,.;:!¡?¿-]+/, "").trim();
  return { woke: true, rest };
}

/** Preferencia del botón en este equipo. */
export function loadWakeSetting(storage) {
  try { return storage?.getItem(WAKE_STORAGE_KEY) === "1"; } catch { return false; }
}
export function saveWakeSetting(storage, on) {
  try { if (on) storage?.setItem(WAKE_STORAGE_KEY, "1"); else storage?.removeItem(WAKE_STORAGE_KEY); } catch { /* sin almacenamiento */ }
}

/** Espera antes de volver a abrir el micrófono tras un error (para no quedar en un ciclo que gaste batería). */
export function retryDelay(failures) {
  return Math.min(30000, 600 * 2 ** Math.max(0, failures));
}

// Frases para terminar cuando se llamó con «Hey Axira» (como «gracias, eso es todo» en el carro).
const GOODBYES = [
  "eso es todo", "es todo", "nada mas", "ya termine", "ya esta", "adios", "hasta luego", "chao", "bye",
  "gracias axira", "muchas gracias", "gracias eso es todo", "no gracias", "listo gracias", "thats all", "thank you thats all",
];
/** ¿Lo dicho es una despedida corta? (solo frases cortas, para no cerrar a mitad de una pregunta) */
export function isGoodbye(text) {
  const t = normalize(text);
  if (!t || t.split(" ").length > 6) return false;
  if (t === "gracias" || t === "thanks" || t === "thank you") return true;
  return GOODBYES.some(g => t === g || t.startsWith(g + " ") || t.endsWith(" " + g));
}

/** Tras llamarla con la voz, Axira se cierra sola si no le hablas en este tiempo. */
export const WAKE_IDLE_CLOSE_MS = 25000;

/** Un panel de voz avisa que usa (o suelta) el micrófono: «Hey Axira» se aparta mientras tanto. */
export const MIC_EVENT = "axira-mic";
export function claimMic(busy) {
  try { window.dispatchEvent(new CustomEvent(MIC_EVENT, { detail: busy ? "busy" : "free" })); } catch { /* sin ventana */ }
}
