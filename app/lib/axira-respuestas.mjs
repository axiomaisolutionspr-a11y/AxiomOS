/**
 * Respuestas frecuentes de Axira grabadas en video (método v7 / LongCat, aprobadas por Rolando el 11-dic-2026).
 * Si la pregunta del visitante es una de estas, Axira contesta con su video real (su voz y su boca) al instante,
 * sin pasar por el cerebro ni por la voz clonada. Todo lo demás sigue igual (cerebro + voz clonada + video v7).
 *
 * `text` es lo que ella DICE en el video (transcrito del audio final), para que el chat muestre lo mismo.
 */
export const RESPUESTAS_DIR = "/axira/respuestas/";
export const ESCUCHA = { video: "/axira/respuestas/r0_escucha.mp4", base: "/axira/respuestas/reposo.jpg" };

export const RESPUESTAS = {
  r2_que_es: "Somos AxiomAI, una empresa de Puerto Rico. Creamos el CRM con Axira, que atiende a tus clientes por llamada y WhatsApp a cualquier hora.",
  r3_precio: "El plan Básico cuesta $9.99 al mes los primeros 3 meses y luego $17.95. La activación es gratis y el IVU va aparte.",
  r4_pro: "El plan Pro cuesta $29.99 al mes. Cada plan incluye dos usuarios por negocio.",
  r5_que_hace: "Yo te contesto las llamadas y los mensajes de WhatsApp, tomo los datos de tus clientes y te coordino las citas aunque sea de madrugada.",
  r6_cita: "¡Claro que sí! Dime qué día y a qué hora te queda mejor y te separo el espacio para la demostración.",
  r7_persona: "Con mucho gusto. Un compañero de AxiomAI se comunica contigo en breve.",
  r8_despedida: "Gracias por visitarnos. Ya tú sabes, aquí estoy cuando me necesites.",
};

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[^a-z0-9ñ ]+/g, " ").replace(/\s+/g, " ").trim();

const has = (t, ...words) => words.some(w => new RegExp(`(^| )${w}( |$)`).test(t));

/**
 * Devuelve { id, video, text } si la pregunta corresponde a una respuesta grabada, o null.
 * Solo en español y solo con preguntas cortas y claras: ante la duda, null (contesta el cerebro).
 */
export function matchRespuesta(question, lang = "es") {
  if (lang !== "es") return null;
  const t = norm(question);
  if (!t) return null;
  const words = t.split(" ").length;
  if (words > 14) return null;

  let id = null;
  const precio = has(t, "precio", "precios", "cuesta", "cuestan", "costo", "costos", "cobran", "cobras", "vale", "valen", "tarifa", "tarifas", "mensualidad")
    || /cuanto (es|sale|me sale|seria|cobran|cuesta|vale)/.test(t);
  if (/(hablar|comunicar(me)?|contactar|pasar(me)?|comunica(me)?) (con )?(una |un |alguna |algun )?(persona|humano|agente|representante|alguien|vendedor|ser humano)/.test(t)
    || /(quiero|necesito|prefiero) (una |un )?(persona|humano|agente|representante)/.test(t)
    || /que me (llamen|llame|contacten)/.test(t)) id = "r7_persona";
  else if (has(t, "cita", "demo", "demostracion", "reunion", "agendar", "agenda", "agendame", "coordinar") && !precio
    && /(quiero|quisiera|puedo|podemos|me gustaria|hacer|sacar|separar|agendar|agendame|coordinar|una|reservar)/.test(t)) id = "r6_cita";
  else if (precio && has(t, "pro")) id = "r4_pro";
  else if (precio && !has(t, "instalacion", "hardware", "robot", "robots", "minuto", "minutos", "llamada", "llamadas", "mensaje", "mensajes")) id = "r3_precio";
  else if (/que (haces|puedes hacer|hace axira|sabes hacer)|para que (sirves|sirve axira)|en que me (ayudas|puedes ayudar)|como me (ayudas|puedes ayudar)/.test(t)) id = "r5_que_hace";
  else if (/que es (axiomai|axiom ai|axiom|esto|esta empresa)|quienes son|quien(es)? (eres|es) axiomai|que (empresa|compania) (es|son)|que hacen ustedes|a que se dedican/.test(t)) id = "r2_que_es";
  else if (words <= 6 && (has(t, "adios", "bye", "chao", "chau") || /hasta (luego|pronto|manana)|nos vemos|eso es todo|eso seria todo/.test(t))) id = "r8_despedida";

  return id ? { id, video: `${RESPUESTAS_DIR}${id}.mp4`, text: RESPUESTAS[id] } : null;
}
