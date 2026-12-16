export const OFFER_CHANNELS = ["whatsapp", "messenger", "instagram", "web"];
export const OFFER_PRODUCTS = {
  whatsapp: "WhatsApp",
  crm: "CRM",
  brain: "AxiomOS Brain",
  recepcion: "Recepción IA",
  automatizacion: "Automatización",
  publicidad: "Publicidad",
  robotica: "Robótica",
  integraciones: "Integraciones",
};

const PRODUCT_ALIASES = {
  whatsapp: ["whatsapp"], crm: ["crm", "pos"], brain: ["brain"],
  recepcion: ["recepcion", "recepcionista", "receptionist", "telefonia", "voice", "llamada", "llamadas", "calls"],
  automatizacion: ["automatizacion", "automation"],
  publicidad: ["publicidad", "anuncio", "anuncios", "advertising", "video", "ads"],
  robotica: ["robotica", "robot", "robots", "robotics"],
  integraciones: ["integracion", "integraciones", "integration", "integrations"],
};

const GENERIC_NAME_WORDS = new Set(["plan", "axiomos", "axiomai", "de", "del", "el", "la"]);
const PUERTO_RICO = "America/Puerto_Rico";
const MAX_MONEY = /^(?:0|[1-9]\d{0,5})(?:\.(\d{1,2}))?$/;
const normalize = (value) => String(value ?? "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase();
const commercialWords = /\b(?:ofertas?|promocion(?:es)?|promos?|descuentos?|especiales?|precios?|tarifas?|costos?|cuesta(?:n)?|offers?|promotions?|deals?|specials?|discounts?|pric(?:e|es|ing)|costs?|how much)\b/;
const followUp = /\b(?:hasta cuando|hasta que dia|sigue(?: vigente)?|todavia|vence|vencimiento|la de|el de|plan(?:es)?|basico|pro|premium|still|that one|until when|expires?|when does it end)\b/;
const moneyMention = /[$€£]|\b(?:usd|d[oó]lares?|dollars?|centavos?|cents)\b|\b\d{1,6}[.,]\d{2}\b/i;

/** "Plan Básico AxiomOS: $9.99/mes (regular $17.95). Plan Pro AxiomOS: $29.99/mes" */
function planList(offers, english) {
  return offers.map((offer) => {
    const regular = offer.normal_cents > offer.promo_cents ? ` (regular ${offerMoney(offer.normal_cents)})` : "";
    return `${offer.name}: ${offerMoney(offer.promo_cents)}/${english ? "mo" : "mes"}${regular}`;
  }).join(". ");
}

const PRICE_TALK = new Set(("cuanto cuanta cuesta cuestan costo costos precio precios tarifa tarifas valor sale salen pagar pago mensual mes al por " +
  "el la los las un una de del que cual cuales son es me nos te le y o a en para con sus su tus ustedes tienen tiene ofrecen manejan " +
  "plan planes paquete paquetes servicio servicios axira axiomai axiomos crm sistema app aplicacion asistente virtual implementar " +
  "contratar instalar usar empezar comenzar ofertas oferta promocion promociones especial especiales info informacion saber quiero " +
  "quisiera gustaria me puedes podrias dar decir ver lista catalogo hola buenas buenos dias tardes noches gracias porfa favor por " +
  "how much does do what is are the your you have price prices pricing cost costs plan plans offers deals of for it a an to i want know").split(" "));
/** ¿Es una pregunta general de precios (solo palabras de precio y de nuestros servicios)? */
function genericPriceQuestion(query) {
  return query.trim().split(/\s+/).filter(Boolean).every((word) => PRICE_TALK.has(word) || /^\d+$/.test(word));
}

/** Planes vigentes como "información aprobada" para Axira Asiste (uso interno del equipo). */
export function offersKnowledge(catalog, now = Date.now()) {
  if (!catalog || catalog.status !== "ok") return null;
  const active = catalog.offers.filter((offer) => getOfferState(offer, now) === "active");
  if (!active.length) return null;
  const body = active.map((offer) => {
    const regular = offer.normal_cents > offer.promo_cents ? ` (regular ${offerMoney(offer.normal_cents)})` : "";
    const setup = Number(offer.activation_cents) > 0 ? ` Activación ${offerMoney(offer.activation_cents)}.` : " Sin cargo de activación.";
    return `${offer.name}: ${offerMoney(offer.promo_cents)}/mes${regular}.${setup} ${offer.tax_included ? "Impuestos incluidos." : "IVU aparte."} ${offer.terms_es || ""} ${offer.external_es || ""}`.replace(/\s+/g, " ").trim();
  }).join(" | ");
  return { title: "Planes y precios vigentes (aprobados en el CRM)", body: `${body} | Robots, páginas web, anuncios e integraciones se cotizan aparte según lo que necesite el cliente.` };
}

export function puertoRicoLocalDateTime(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: PUERTO_RICO, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

function parseLocalDateTime(value) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(`${value}:00-04:00`);
  if (!Number.isFinite(date.getTime()) || puertoRicoLocalDateTime(date) !== value) return null;
  return date.toISOString();
}

function parseCents(value) {
  if (!MAX_MONEY.test(value)) return null;
  const [dollars, fraction = ""] = value.split(".");
  return Number(dollars) * 100 + Number(fraction.padEnd(2, "0"));
}

export function validateOfferInput(raw) {
  const name = String(raw.name ?? "").trim();
  const product = String(raw.product ?? "");
  const start = parseLocalDateTime(String(raw.start ?? ""));
  const end = parseLocalDateTime(String(raw.end ?? ""));
  const normal = parseCents(String(raw.normal ?? "").trim());
  const promo = parseCents(String(raw.promo ?? "").trim());
  const activation = parseCents(String(raw.activation ?? "").trim());
  const tax = String(raw.tax ?? "");
  const termsEs = String(raw.termsEs ?? "").trim();
  const termsEn = String(raw.termsEn ?? "").trim();
  const externalEs = String(raw.externalEs ?? "").trim();
  const externalEn = String(raw.externalEn ?? "").trim();
  const slots = String(raw.maxClients ?? "").trim();
  const maxClients = slots === "" ? null : Number(slots);
  const channels = Array.isArray(raw.channels) ? [...new Set(raw.channels)] : [];

  if (!Object.hasOwn(OFFER_PRODUCTS, product) || name.length < 3 || name.length > 80) {
    return { ok: false, error: "Escribe un nombre válido y selecciona un servicio." };
  }
  if (normal === null || promo === null || activation === null || promo > normal) {
    return { ok: false, error: "Verifica las cantidades en USD. El precio promocional debe ser igual o menor al regular." };
  }
  if (!start || !end || start >= end) {
    return { ok: false, error: "Comprueba que el vencimiento sea posterior al inicio en hora de Puerto Rico." };
  }
  if (!channels.length || channels.some((channel) => !OFFER_CHANNELS.includes(channel))) {
    return { ok: false, error: "Selecciona al menos un canal válido." };
  }
  if (!["included", "excluded"].includes(tax) || !termsEs || termsEs.length > 120 ||
    termsEn.length > 120 || !externalEs || externalEs.length > 80 || externalEn.length > 80) {
    return { ok: false, error: "Indica el tratamiento de impuestos, el contrato y los gastos externos. Revisa los límites de texto." };
  }
  if (maxClients !== null && (!/^\d{1,5}$/.test(slots) || maxClients < 1 || maxClients > 10000)) {
    return { ok: false, error: "El máximo de clientes debe ser un entero entre 1 y 10,000." };
  }
  return {
    ok: true,
    value: { name, product, start, end, normal, promo, activation, taxIncluded: tax === "included",
      termsEs, termsEn, externalEs, externalEn, maxClients, channels },
  };
}

export function isOfferQuestion(message, history = []) {
  const normalized = normalize(message);
  return commercialWords.test(normalized) || moneyMention.test(message) ||
    (followUp.test(normalized) && history.slice(-6).some(({ text }) =>
      commercialWords.test(normalize(text)) || moneyMention.test(text)));
}

export function hasUnverifiedCommercialClaim(message) {
  const normalized = normalize(message);
  return moneyMention.test(message) ||
    /\b\d+[.,]?\d*\s*%|\b(?:precio|tarifa|price|rate|costo|cost|activacion|setup|monthly)\b.{0,32}\b\d+|\b(?:oferta|promocion|discount|promotion|deal)\b.{0,48}\b(?:vigente|valid|vence|ends|hasta|until|gratis|free)\b|\b(?:mes(?:es)? gratis|months? free|free months?|cupos? (?:disponibles?|confirmados?)|slots? available)\b/.test(normalized);
}

export function offerLanguage(explicitLanguage, message) {
  if (explicitLanguage === "en" || explicitLanguage === "es") return explicitLanguage;
  return /\b(?:what|which|how much|do you|pricing|prices?|costs?|discounts?|offers?|deals?|until|expires?)\b/i.test(message)
    ? "en" : "es";
}

export function getOfferState(offer, now = Date.now()) {
  if (offer.status !== "approved") return offer.status;
  const start = Date.parse(offer.starts_at);
  const end = Date.parse(offer.ends_at);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return "unavailable";
  if (end <= now) return "expired";
  if (start > now) return "scheduled";
  return "active";
}

export const offerMoney = (cents) => new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD",
}).format(cents / 100);

/** Una oferta "sin fecha de cierre" (vence a más de un año) no menciona vencimiento: sigue hasta que el dueño la quite. */
export const OPEN_ENDED_MS = 366 * 24 * 3600 * 1000;
const openEnded = (iso, now = Date.now()) => Date.parse(iso) - now > OPEN_ENDED_MS;

function offerEnd(iso, english) {
  return new Intl.DateTimeFormat(english ? "en-US" : "es-PR", {
    timeZone: PUERTO_RICO, day: "numeric", month: "long", year: "numeric",
    hour: "numeric", minute: "2-digit",
  }).format(new Date(iso));
}

/**
 * @param {{status: string, offers: Array<object>}} catalog
 * @param {{language?: string, message?: string, history?: Array<{role: string, text: string}>, maxChars?: number, now?: number}} [options]
 */
export function formatOffersReply(catalog, { language = "es", message = "", history = [], maxChars = 480, now = Date.now() } = {}) {
  const english = language === "en";
  if (catalog.status === "unavailable") {
    return english ? "I can’t verify the current offers right now. Which service can we help you with?"
      : "Ahora mismo no puedo verificar las ofertas vigentes. ¿Con qué servicio podemos ayudarte?";
  }
  const active = catalog.offers.filter((offer) => getOfferState(offer, now) === "active");
  const query = ` ${normalize(message).replace(/[^a-z0-9]+/g, " ")} `;
  const context = followUp.test(normalize(message))
    ? ` ${normalize(history.filter((item) => item.role === "user").at(-1)?.text ?? "").replace(/[^a-z0-9]+/g, " ")} `
    : "";
  const requested = Object.entries(PRODUCT_ALIASES).filter(([, aliases]) =>
    aliases.some((alias) => query.includes(` ${alias} `)));
  if (!requested.length && context) {
    requested.push(...Object.entries(PRODUCT_ALIASES).filter(([, aliases]) =>
      aliases.some((alias) => context.includes(` ${alias} `))));
  }
  const names = active.filter((offer) => {
    const words = normalize(offer.name).split(/[^a-z0-9]+/).filter((word) => word && !GENERIC_NAME_WORDS.has(word));
    return words.length > 0 && words.every((word) => query.includes(` ${word} `));
  });
  let offers = names.length ? names : requested.length
    ? active.filter((offer) => requested.some(([key]) => key === offer.product_key)) : active;
  // Las llamadas con Axira vienen dentro de los planes (minutos incluidos): se contestan con los planes y sus precios.
  const callsOnly = !offers.length && requested.length > 0 && requested.every(([key]) => key === "recepcion");
  if (callsOnly) offers = active;
  if (!offers.length) {
    // Servicio sin plan propio: nunca contestar solo "no hay promoción"; se dice cómo se cotiza y, si aplica, los planes.
    if (requested.some(([key]) => key === "robotica")) {
      return english ? "Robots are quoted by model and by the task you want to automate, including installation and support in Puerto Rico. What task would you like to automate?"
        : "Los robots se cotizan según el modelo y la tarea que quieras automatizar, con instalación y soporte en Puerto Rico. ¿Qué tarea te gustaría automatizar?";
    }
    if (!active.length) {
      return english ? "That service is quoted based on what you need. What would you like to accomplish so we can prepare your quote?"
        : "Ese servicio se cotiza según lo que necesites. ¿Qué te gustaría lograr para prepararte la cotización?";
    }
    const plans = planList(active, english);
    const result = english ? `That service is quoted based on what you need. As a reference, our current plans: ${plans}. Shall we prepare a quote for you?`
      : `Ese servicio se cotiza según lo que necesites. Como referencia, nuestros planes vigentes: ${plans}. ¿Te preparamos una cotización?`;
    if (result.length <= maxChars) return result;
    return english ? `Our current plans: ${plans}. Shall we prepare a quote for you?` : `Nuestros planes vigentes: ${plans}. ¿Te preparamos una cotización?`;
  }
  if (offers.length > 1 || (!requested.length && !names.length)) {
    // Pregunta general de precios ("¿cuánto cuesta?", "precios", "¿cuánto cuesta Axira?"): se dan los precios.
    // Si menciona otra cosa que no vendemos ("pintar un apartamento"), no se dan cifras: se pregunta qué servicio.
    if (!callsOnly && !requested.length && !names.length && !genericPriceQuestion(query)) {
      const names = offers.map((offer) => offer.name).join(", ");
      const result = english ? `Our current plans are ${names}. Which one would you like pricing and terms for?`
        : `Nuestros planes vigentes son ${names}. ¿De cuál quieres los precios y las condiciones?`;
      if (result.length <= maxChars) return result;
      return english ? "Which service would you like us to check pricing and terms for?"
        : "¿De qué servicio quieres que verifiquemos los precios y las condiciones?";
    }
    const list = offers.map((offer) => {
      const regular = offer.normal_cents > offer.promo_cents
        ? (english ? ` (regular ${offerMoney(offer.normal_cents)})` : ` (regular ${offerMoney(offer.normal_cents)})`) : "";
      return `${offer.name}: ${offerMoney(offer.promo_cents)}/${english ? "mo" : "mes"}${regular}`;
    }).join(". ");
    const sameEnd = offers.every((offer) => offer.ends_at === offers[0].ends_at);
    const noSetup = offers.every((offer) => Number(offer.activation_cents) === 0);
    const sameTax = offers.every((offer) => offer.tax_included === offers[0].tax_included);
    const extras = [
      noSetup ? (english ? "No setup fee." : "Sin cargo de activación.") : "",
      sameTax ? (english ? (offers[0].tax_included ? "Tax included." : "Tax extra.")
        : (offers[0].tax_included ? "Impuestos incluidos." : "Impuestos aparte.")) : "",
      sameEnd && !openEnded(offers[0].ends_at, now) ? (english ? `Ends ${offerEnd(offers[0].ends_at, true)} (Puerto Rico time).`
        : `Vence el ${offerEnd(offers[0].ends_at, false)} (hora de Puerto Rico).`) : "",
    ].filter(Boolean).join(" ");
    const lead = callsOnly ? (english ? "Calls with Axira are included in our plans. " : "Las llamadas con Axira vienen incluidas en nuestros planes. ") : "";
    const result = english ? `${lead}${list}. ${extras} Which one would you like the full details for?`
      : `${lead}${list}. ${extras} ¿De cuál quieres todos los detalles?`;
    if (result.length <= maxChars) return result;
    return english ? "Which service would you like us to check pricing and terms for?"
      : "¿De qué servicio quieres que verifiquemos los precios y las condiciones?";
  }
  const [offer] = offers;
  const terms = english ? offer.terms_en : offer.terms_es;
  const external = english ? offer.external_en : offer.external_es;
  const fallback = english ? "I can confirm the full pricing and terms with our team."
    : "Podemos confirmar el precio y todas las condiciones con nuestro equipo.";
  if (!terms || !external) return fallback;

  const expiry = offerEnd(offer.ends_at, english);
  const price = offerMoney(offer.promo_cents);
  const regular = offerMoney(offer.normal_cents);
  const activation = offerMoney(offer.activation_cents);
  const tax = english ? (offer.tax_included ? "Tax included." : "Tax extra.")
    : (offer.tax_included ? "Impuestos incluidos." : "Impuestos aparte.");
  const capacity = !offer.max_clients ? "" : english ? " Availability must be confirmed." : " Cupos sujetos a confirmación.";
  const regularText = offer.normal_cents > offer.promo_cents ? ` (regular ${regular})` : "";
  const setup = Number(offer.activation_cents) === 0
    ? (english ? "No setup fee." : "Sin cargo de activación.")
    : (english ? `Setup ${activation}.` : `Activación ${activation}.`);
  const result = english
    ? `${offer.name} · ${price}/mo${regularText}. ${setup} ${tax} ${terms} ${external}${openEnded(offer.ends_at, now) ? "" : ` Ends ${expiry} (Puerto Rico time).`}${capacity}`
    : `${offer.name} · ${price}/mes${regularText}. ${setup} ${tax} ${terms} ${external}${openEnded(offer.ends_at, now) ? "" : ` Vence el ${expiry} (hora de Puerto Rico).`}${capacity}`;
  return result.length <= maxChars ? result : fallback;
}
