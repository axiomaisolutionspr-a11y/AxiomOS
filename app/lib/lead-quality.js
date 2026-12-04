// Filtro de calidad de prospectos ("¿es cliente o es curioso?").
// Lee la conversación de un prospecto y le da una puntuación de 0 a 100 con las razones a la vista.
// - No usa IA ni servicios externos: reglas claras que el vendedor entiende y puede corregir.
// - No borra ni bloquea a nadie: solo ordena y sugiere el próximo paso. El vendedor siempre puede cambiar la etiqueta.
// - Pensado para ventas directas en Puerto Rico (purificadores, baterías solares, equipos para el hogar),
//   pero las señales son generales y sirven para otros negocios.

/** @typedef {"listo" | "tibio" | "curioso" | "descartado"} LeadTier */
/** @typedef {"meta_ad" | "referido" | "puerta" | "organico" | "web" | "desconocido"} LeadSource */
/** @typedef {{ from: "client" | "axira" | "agent" | "system", text: string }} LeadMessage */
/**
 * @typedef {{
 *   messages: LeadMessage[],
 *   source?: LeadSource,
 *   hoursSinceLastClient?: number | null,
 *   hasAppointment?: boolean,
 *   manualTier?: LeadTier | null,
 * }} LeadInput
 */
/** @typedef {{ key: string, points: number, es: string, en: string }} LeadReason */
/**
 * @typedef {{ score: number, tier: LeadTier, manual: boolean, reasons: LeadReason[],
 *   next: { es: string, en: string } }} LeadQuality
 */

export const LEAD_TIERS = /** @type {const} */ (["listo", "tibio", "curioso", "descartado"]);
export const LEAD_BASE_SCORE = 40;
export const LEAD_READY_AT = 70;
export const LEAD_WARM_AT = 40;

/** Minúsculas, sin acentos ni signos raros, espacios simples. */
export function normalizeText(text) {
  return String(text ?? "")
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}\s?¿!¡$]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const words = (t) => (t ? t.split(" ").filter(Boolean) : []);
const hasAny = (t, list) => list.some((w) => (w.includes(" ") ? t.includes(w) : new RegExp(`(^|\\s)${w}(\\s|$|\\?)`).test(t)));

// Los 78 municipios de Puerto Rico (sin acentos) y zonas comunes.
const PUEBLOS = [
  "adjuntas", "aguada", "aguadilla", "aguas buenas", "aibonito", "anasco", "arecibo", "arroyo", "barceloneta", "barranquitas",
  "bayamon", "cabo rojo", "caguas", "camuy", "canovanas", "carolina", "catano", "cayey", "ceiba", "ciales", "cidra", "coamo",
  "comerio", "corozal", "culebra", "dorado", "fajardo", "florida", "guanica", "guayama", "guayanilla", "guaynabo", "gurabo",
  "hatillo", "hormigueros", "humacao", "isabela", "jayuya", "juana diaz", "juncos", "lajas", "lares", "las marias", "las piedras",
  "loiza", "luquillo", "manati", "maricao", "maunabo", "mayaguez", "moca", "morovis", "naguabo", "naranjito", "orocovis",
  "patillas", "penuelas", "ponce", "quebradillas", "rincon", "rio grande", "sabana grande", "salinas", "san german", "san juan",
  "san lorenzo", "san sebastian", "santa isabel", "toa alta", "toa baja", "trujillo alto", "utuado", "vega alta", "vega baja",
  "vieques", "villalba", "yabucoa", "yauco", "rio piedras", "santurce", "levittown", "condado", "hato rey",
];

// Señales. Cada una cuenta una sola vez por prospecto.
const SIGNALS = {
  visita: ["visita", "visitar", "venir", "ven", "vengas", "veanme", "vengan", "vienes", "puedes venir", "pueden venir", "demostracion", "ensenar", "ensename", "ensenarmelo", "cita", "agendar", "agenda", "pasar por", "verlo", "en mi casa", "a mi casa"],
  diaHora: ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo", "manana en la", "en la manana", "en la tarde", "en la noche", "a las", "am", "pm", "este fin", "fin de semana"],
  necesidad: ["nevera", "apagon", "apagones", "se va la luz", "sin luz", "luz", "abanico", "aire", "planta", "generador", "agua de la casa", "agua de la pluma", "pluma", "mi familia", "los nenes", "mis hijos", "mi mama", "mi papa", "oxigeno", "equipo medico", "cisterna", "sabor del agua", "agua sucia"],
  pago: ["financiamiento", "financian", "financiar", "plazos", "pagos", "mensualidad", "mensual", "credito", "tarjeta", "pronto", "cash", "ath movil", "como se paga", "forma de pago"],
  dueno: ["mi casa", "soy dueno", "soy duena", "casa propia", "mi residencia", "mi hogar"],
  urgencia: ["hoy", "esta semana", "lo antes posible", "urgente", "ya mismo", "cuanto antes", "rapido"],
  llamada: ["llamame", "llameme", "me llamas", "me puedes llamar", "mi numero", "mi telefono", "mi cel", "escribeme al"],
  precioSolo: ["cuanto cuesta", "cuanto vale", "precio", "precios", "costo", "cuanto es", "cuanto sale", "cuanto"],
  curioso: ["solo estoy mirando", "solo mirando", "curiosidad", "por curiosidad", "solo queria saber", "por ahora no", "ahora no", "mas adelante", "despues veo", "lo voy a pensar", "no tengo dinero", "no tengo chavos", "no tengo presupuesto", "esta caro", "muy caro", "carisimo"],
  regalo: ["regalan", "gratis", "free", "rifa", "sorteo", "premio", "regalo"],
  noInteresa: ["no me interesa", "no estoy interesado", "no estoy interesada", "ya compre", "ya lo compre", "ya tengo uno", "no gracias", "dejen de escribir", "no me escriban", "dame de baja", "darme de baja", "stop", "borrame"],
  info: ["info", "informacion", "mas info", "inf", "detalles"],
};

const reason = (key, points, es, en) => ({ key, points, es, en });

/**
 * Calcula la calidad de un prospecto.
 * @param {LeadInput} input
 * @returns {LeadQuality}
 */
export function scoreLead(input) {
  const msgs = Array.isArray(input?.messages) ? input.messages : [];
  const clientRaw = msgs.filter((m) => m && m.from === "client").map((m) => String(m.text ?? ""));
  const client = clientRaw.map(normalizeText);
  const all = client.join(" | ");
  /** @type {LeadReason[]} */
  const reasons = [];
  const add = (r) => reasons.push(r);

  // --- Señales que suben ---
  if (input?.source === "referido") add(reason("referido", 15, "Llegó referido por un cliente", "Referred by a client"));
  if (input?.source === "puerta") add(reason("puerta", 10, "Lo conociste en persona (toque de puerta)", "Met in person (door to door)"));
  if (input?.hasAppointment) add(reason("cita", 25, "Ya tiene cita o demostración", "Already has an appointment"));
  else if (hasAny(all, SIGNALS.visita)) add(reason("visita", 20, "Pidió visita o demostración", "Asked for a visit or demo"));
  if (!input?.hasAppointment && hasAny(all, SIGNALS.diaHora)) add(reason("diaHora", 10, "Propuso día u hora", "Suggested a day or time"));
  const pueblo = PUEBLOS.find((p) => hasAny(all, [p]));
  if (pueblo) add(reason("pueblo", 10, "Dijo en qué pueblo vive", "Said which town they live in"));
  if (hasAny(all, SIGNALS.necesidad)) add(reason("necesidad", 10, "Explicó una necesidad concreta", "Explained a concrete need"));
  if (hasAny(all, SIGNALS.pago)) add(reason("pago", 10, "Preguntó cómo pagar o financiar", "Asked about payment or financing"));
  if (hasAny(all, SIGNALS.dueno)) add(reason("dueno", 5, "Habla de su propia casa", "Talks about their own home"));
  if (hasAny(all, SIGNALS.urgencia)) add(reason("urgencia", 8, "Tiene prisa", "Is in a hurry"));
  if (hasAny(all, SIGNALS.llamada) || /\b\d{3}[\s.-]?\d{3}[\s.-]?\d{4}\b/.test(clientRaw.join(" "))) add(reason("llamada", 10, "Pidió que lo llamen o dio su teléfono", "Asked for a call or gave a phone"));
  if (client.length >= 3) add(reason("conversa", 8, "Mantiene la conversación", "Keeps the conversation going"));
  if (client.some((t) => words(t).length >= 10)) add(reason("detalle", 5, "Escribe con detalle", "Writes in detail"));

  // --- Señales que bajan ---
  const onlyPrice = client.length > 0 && client.every((t) => hasAny(t, SIGNALS.precioSolo) && words(t).length <= 6);
  if (onlyPrice) add(reason("precioSolo", -15, "Solo preguntó el precio, sin dar ningún dato", "Only asked the price, no other details"));
  const tiny = client.length > 0 && client.every((t) => words(t).length <= 2 && (hasAny(t, SIGNALS.info) || hasAny(t, SIGNALS.precioSolo) || t === "" || t === "?" || t === "hola"));
  if (tiny && !onlyPrice) add(reason("corto", -12, "Solo escribió \"info\" o una palabra", "Only wrote \"info\" or one word"));
  const emojiOnly = clientRaw.length > 0 && clientRaw.every((t) => normalizeText(t).replace(/[?¿!¡$]/g, "").trim() === "");
  if (emojiOnly) add(reason("emoji", -12, "Solo mandó emojis o stickers", "Only sent emojis or stickers"));
  if (hasAny(all, SIGNALS.curioso)) add(reason("curioso", -20, "Dijo que solo está mirando o que no es ahora", "Said they're just looking or not now"));
  if (hasAny(all, SIGNALS.regalo) && !hasAny(all, SIGNALS.visita)) add(reason("regalo", -8, "Pregunta por regalos o cosas gratis", "Asks about freebies"));
  const last = msgs.filter((m) => m && m.from !== "system").at(-1);
  const waiting = last && last.from !== "client";
  const hrs = input?.hoursSinceLastClient;
  if (waiting && typeof hrs === "number" && hrs >= 48) add(reason("silencio48", -20, "No contesta hace más de 2 días", "No reply in over 2 days"));
  else if (waiting && typeof hrs === "number" && hrs >= 24) add(reason("silencio24", -12, "No contesta hace más de un día", "No reply in over a day"));
  if (client.length === 0) add(reason("sinMensaje", -10, "Todavía no ha escrito nada", "Hasn't written anything yet"));
  if (input?.source === "meta_ad" && !pueblo && !hasAny(all, SIGNALS.visita) && !hasAny(all, SIGNALS.necesidad))
    add(reason("anuncioSinDatos", -5, "Viene de un anuncio y no ha dado datos", "Came from an ad and gave no details"));

  const negative = hasAny(all, SIGNALS.noInteresa);
  let score = LEAD_BASE_SCORE + reasons.reduce((n, r) => n + r.points, 0);
  if (negative) {
    reasons.unshift(reason("noInteresa", 0, "Dijo que no le interesa o que ya compró", "Said not interested or already bought"));
    score = Math.min(score, 5);
  }
  score = Math.max(0, Math.min(100, Math.round(score)));

  /** @type {LeadTier} */
  let tier = negative ? "descartado" : score >= LEAD_READY_AT ? "listo" : score >= LEAD_WARM_AT ? "tibio" : "curioso";
  const manual = !!input?.manualTier && LEAD_TIERS.includes(input.manualTier);
  if (manual) tier = /** @type {LeadTier} */ (input.manualTier);

  reasons.sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  return { score, tier, manual, reasons, next: NEXT_STEP[tier] };
}

export const NEXT_STEP = {
  listo: { es: "Llámalo hoy y confirma la visita.", en: "Call today and confirm the visit." },
  tibio: { es: "Axira le da seguimiento con preguntas cortas hasta que dé su pueblo y un día.", en: "Axira follows up with short questions until they give a town and a day." },
  curioso: { es: "Axira contesta sola con la información aprobada. No gastes una visita todavía.", en: "Axira answers alone with approved info. Don't spend a visit yet." },
  descartado: { es: "No insistir. Se archiva y no recibe promociones.", en: "Don't push. Archive it; no promotions." },
};

/**
 * Preguntas que Axira hace para calificar, en orden. Devuelve la primera que el prospecto todavía no ha contestado.
 * @param {LeadQuality} q
 * @returns {{ es: string, en: string } | null}
 */
export function nextQualifyingQuestion(q) {
  if (q.tier === "descartado" || q.tier === "listo") return null;
  const has = (k) => q.reasons.some((r) => r.key === k);
  if (!has("necesidad")) return { es: "¿Lo buscas para tu casa o para un negocio? ¿Qué te gustaría resolver?", en: "Is it for your home or a business? What would you like to solve?" };
  if (!has("pueblo")) return { es: "¿En qué pueblo estás? Así te digo qué días paso por tu área.", en: "Which town are you in? I'll tell you which days I'm in your area." };
  if (!has("visita") && !has("cita")) return { es: "La demostración en tu casa es gratis. ¿Te gustaría verla?", en: "The in-home demo is free. Would you like to see it?" };
  if (!has("diaHora") && !has("cita")) return { es: "¿Qué día y hora te funciona?", en: "What day and time works for you?" };
  return null;
}

/**
 * Resumen para el panel: cuántos hay en cada grupo.
 * @param {LeadQuality[]} list
 */
export function summarizeLeads(list) {
  const out = { listo: 0, tibio: 0, curioso: 0, descartado: 0, total: list.length };
  for (const q of list) out[q.tier] += 1;
  return out;
}
