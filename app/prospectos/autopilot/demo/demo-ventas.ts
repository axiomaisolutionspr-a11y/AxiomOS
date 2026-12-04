// Perfil de demostración "Ventas directas": vendedor independiente que vende purificadores de agua alcalina,
// baterías solares y otros equipos (preparado para la reunión con Chris A. Pérez, 3 dic 2026).
// TODO es ficticio: nombres, teléfonos, existencias, precios de ejemplo y citas. Nada envía mensajes ni llama.
// Reglas: no se prometen beneficios de salud del agua alcalina ni ahorros/incentivos solares no escritos.
import type { DemoCall, DemoConversation, DemoFollowup, DemoProspect } from "./demo-data";

type L = { es: string; en: string };

export type InventoryItem = {
  id: string; name: L; category: L; stock: number; min: number; price: number | null; unit: L;
  refillMonths?: number; // productos que se reponen (filtros): Axira avisa la recompra
};
export type Appointment = {
  id: string; prospectId: string; dayOffset: number; time: string; kind: "demo" | "instalacion" | "filtro" | "seguimiento";
  place: L; note: L; confirmed: boolean;
};

export const VENTAS_PROSPECTS: DemoProspect[] = [
  { id: "v1", name: "María Santiago (demo)", business: { es: "Casa · Bayamón", en: "Home · Bayamón" }, channel: "whatsapp", stage: "nuevo", owner: null, phoneLast4: "1101", consent: true, value: 0, note: { es: "Vio el anuncio del purificador en Facebook. Quiere saber cómo funciona.", en: "Saw the purifier ad on Facebook. Wants to know how it works." } },
  { id: "v2", name: "Luis Rodríguez (demo)", business: { es: "Casa · Caguas", en: "Home · Caguas" }, channel: "messenger", stage: "interesado", owner: "Chris", phoneLast4: "1202", consent: true, value: 0, note: { es: "Le preocupan los apagones. Pregunta por batería solar para la nevera y el abanico.", en: "Worried about outages. Asks about a solar battery for the fridge and fan." } },
  { id: "v3", name: "Carmen Ortiz (demo)", business: { es: "Toque de puerta · Guaynabo", en: "Door-to-door · Guaynabo" }, channel: "whatsapp", stage: "seguimiento", owner: "Chris", phoneLast4: "1303", consent: true, value: 0, note: { es: "Le hice la demostración en su casa. Lo está consultando con su esposo.", en: "Got an in-home demo. She's discussing it with her husband." } },
  { id: "v4", name: "José Vega (demo)", business: { es: "Cliente · Toa Baja", en: "Client · Toa Baja" }, channel: "whatsapp", stage: "cliente", owner: "Chris", phoneLast4: "1404", consent: true, value: 0, note: { es: "Compró purificador hace 6 meses. Le toca cambio de filtro.", en: "Bought a purifier 6 months ago. Filter change is due." } },
  { id: "v5", name: "Ana Colón (demo)", business: { es: "Referida de José Vega · Cataño", en: "Referred by José Vega · Cataño" }, channel: "instagram", stage: "interesado", owner: null, phoneLast4: "1505", consent: false, value: 0, note: { es: "Referida. Pidió no recibir promociones, solo la cita.", en: "Referral. Asked for no promotions, just the appointment." } },
  { id: "v6", name: "Pedro Ramos (demo)", business: { es: "Casa · San Juan", en: "Home · San Juan" }, channel: "web", stage: "perdido", owner: "Chris", phoneLast4: "1606", consent: true, value: 0, note: { es: "Ya compró con otra persona.", en: "Already bought from someone else." } },
  // Prospectos que llegan de anuncios de Meta: para enseñar el filtro de calidad.
  { id: "v7", name: "Wanda Rivera (demo)", business: { es: "Anuncio de Facebook · Bayamón", en: "Facebook ad · Bayamón" }, channel: "whatsapp", stage: "nuevo", owner: null, phoneLast4: "1707", consent: true, value: 0, note: { es: "Llegó por el anuncio del purificador.", en: "Came from the purifier ad." } },
  { id: "v8", name: "Yarelis Cruz (demo)", business: { es: "Anuncio de Facebook", en: "Facebook ad" }, channel: "whatsapp", stage: "nuevo", owner: null, phoneLast4: "1808", consent: true, value: 0, note: { es: "Llegó por el anuncio del purificador.", en: "Came from the purifier ad." } },
  { id: "v9", name: "Kevin Santos (demo)", business: { es: "Anuncio de Instagram", en: "Instagram ad" }, channel: "messenger", stage: "nuevo", owner: null, phoneLast4: "1909", consent: true, value: 0, note: { es: "Llegó por el anuncio de la batería solar.", en: "Came from the solar battery ad." } },
  { id: "v10", name: "Glorimar Díaz (demo)", business: { es: "Anuncio de Instagram", en: "Instagram ad" }, channel: "instagram", stage: "nuevo", owner: null, phoneLast4: "2010", consent: true, value: 0, note: { es: "Reaccionó al anuncio.", en: "Reacted to the ad." } },
  { id: "v11", name: "Héctor Nieves (demo)", business: { es: "Anuncio de Facebook", en: "Facebook ad" }, channel: "whatsapp", stage: "nuevo", owner: null, phoneLast4: "2111", consent: true, value: 0, note: { es: "Llegó por el anuncio de la batería solar.", en: "Came from the solar battery ad." } },
];

// De dónde llegó cada prospecto y cuántas horas lleva sin contestar (para el filtro de calidad).
export const VENTAS_SOURCES: Record<string, "meta_ad" | "referido" | "puerta" | "organico" | "web"> = {
  v1: "meta_ad", v2: "organico", v3: "puerta", v4: "referido", v5: "referido", v6: "web",
  v7: "meta_ad", v8: "meta_ad", v9: "meta_ad", v10: "meta_ad", v11: "meta_ad",
};
export const VENTAS_SILENCE_HOURS: Record<string, number> = { v1: 1, v2: 2, v3: 20, v4: 30, v5: 1, v6: 70, v7: 1, v8: 30, v9: 60, v10: 3, v11: 5 };
export const VENTAS_WITH_APPOINTMENT = new Set(["v3", "v4"]);

export const VENTAS_CONVERSATIONS: DemoConversation[] = [
  { prospectId: "v1", unread: 1, messages: [
    { from: "client", text: { es: "Hola, vi el anuncio del purificador de agua. ¿Cuánto cuesta?", en: "Hi, I saw the water purifier ad. How much is it?" }, at: "9:05" },
  ] },
  { prospectId: "v2", unread: 1, messages: [
    { from: "client", text: { es: "Buenas. ¿La batería solar aguanta la nevera cuando se va la luz?", en: "Hello. Can the solar battery run the fridge during an outage?" }, at: "8:31" },
  ] },
  { prospectId: "v3", unread: 0, messages: [
    { from: "agent", text: { es: "Gracias por recibirme hoy, Carmen. Cualquier duda me escribes.", en: "Thanks for having me today, Carmen. Any questions, just write." }, at: "Ayer" },
    { from: "client", text: { es: "Gracias Chris. Lo hablo con mi esposo y te aviso.", en: "Thanks Chris. I'll talk to my husband and let you know." }, at: "Ayer" },
  ] },
  { prospectId: "v4", unread: 0, messages: [
    { from: "axira", text: { es: "Hola José, ya se cumplen 6 meses de tu purificador. ¿Te agendo el cambio de filtro esta semana?", en: "Hi José, your purifier is 6 months old. Shall I book the filter change this week?" }, at: "Lun" },
    { from: "client", text: { es: "Sí, el jueves en la tarde.", en: "Yes, Thursday afternoon." }, at: "Lun" },
  ] },
  { prospectId: "v5", unread: 1, messages: [
    { from: "client", text: { es: "Hola, José Vega me dio tu número. Quiero ver el purificador.", en: "Hi, José Vega gave me your number. I'd like to see the purifier." }, at: "10:12" },
  ] },
  { prospectId: "v6", unread: 0, messages: [
    { from: "client", text: { es: "Gracias, ya lo compré con otra persona.", en: "Thanks, I already bought it from someone else." }, at: "Mar" },
    { from: "agent", text: { es: "Entendido, Pedro. Si necesitas filtros o servicio, aquí estoy.", en: "Understood, Pedro. If you need filters or service, I'm here." }, at: "Mar" },
  ] },
  { prospectId: "v7", unread: 1, messages: [
    { from: "client", text: { es: "Buenas, vivo en Bayamón y el agua de la pluma sale con mal sabor. Somos 5 en la casa.", en: "Hi, I live in Bayamón and the tap water tastes bad. There are 5 of us at home." }, at: "9:40" },
    { from: "axira", text: { es: "¡Hola Wanda! La demostración en tu casa es gratis. ¿Te gustaría verla?", en: "Hi Wanda! The in-home demo is free. Would you like to see it?" }, at: "9:40" },
    { from: "client", text: { es: "Sí. ¿Tienen plazos? ¿Puedes venir el sábado en la mañana?", en: "Yes. Do you have payment plans? Can you come Saturday morning?" }, at: "9:52" },
  ] },
  { prospectId: "v8", unread: 0, messages: [
    { from: "client", text: { es: "Precio?", en: "Price?" }, at: "Ayer" },
    { from: "axira", text: { es: "¡Hola! El precio depende del modelo y se cotiza en la demostración gratis. ¿En qué pueblo estás?", en: "Hi! The price depends on the model and is quoted at the free demo. Which town are you in?" }, at: "Ayer" },
  ] },
  { prospectId: "v9", unread: 0, messages: [
    { from: "client", text: { es: "info", en: "info" }, at: "Lun" },
    { from: "axira", text: { es: "¡Hola Kevin! ¿La batería la buscas para tu casa? ¿Qué equipos quieres mantener prendidos?", en: "Hi Kevin! Is the battery for your home? Which appliances do you want to keep on?" }, at: "Lun" },
  ] },
  { prospectId: "v10", unread: 1, messages: [
    { from: "client", text: { es: "👍🔥", en: "👍🔥" }, at: "7:15" },
  ] },
  { prospectId: "v11", unread: 1, messages: [
    { from: "client", text: { es: "¿Regalan algo? Solo estoy mirando", en: "Do you give anything away? Just looking" }, at: "8:02" },
  ] },
];

export const VENTAS_REPLIES: Record<string, L[]> = {
  v1: [
    { es: "¿Y me lo pueden enseñar en mi casa?", en: "Can you show it to me at home?" },
    { es: "El sábado en la mañana me funciona.", en: "Saturday morning works for me." },
    { es: "Perfecto, gracias.", en: "Perfect, thanks." },
  ],
  v2: [
    { es: "Vivo en Caguas. ¿Vienen hasta acá?", en: "I live in Caguas. Do you come here?" },
    { es: "Ok, ¿me llamas mañana para coordinar?", en: "Ok, can you call me tomorrow to set it up?" },
  ],
  v3: [
    { es: "Mi esposo quiere verlo también. ¿Puedes volver?", en: "My husband wants to see it too. Can you come back?" },
  ],
  v4: [{ es: "Gracias, ahí los espero.", en: "Thanks, see you then." }],
  v5: [
    { es: "¿Cuándo puedes venir?", en: "When can you come?" },
    { es: "Ok, gracias.", en: "Ok, thanks." },
  ],
  v6: [{ es: "Gracias, lo tendré en cuenta.", en: "Thanks, I'll keep it in mind." }],
  v7: [{ es: "Perfecto, a las 10 me funciona.", en: "Perfect, 10 works for me." }],
  v8: [{ es: "Ok", en: "Ok" }],
  v9: [{ es: "👍", en: "👍" }],
  v10: [{ es: "Vivo en Ponce. Se me va la luz y tengo a mi mamá con oxígeno. ¿Pueden venir?", en: "I live in Ponce. Power goes out and my mom is on oxygen. Can you come?" }],
  v11: [{ es: "Por ahora no, gracias.", en: "Not right now, thanks." }],
};

export const VENTAS_FOLLOWUPS: DemoFollowup[] = [
  { id: "vf1", prospectId: "v3", dueInHours: -18, task: { es: "Llamar a Carmen: ¿lo habló con su esposo?", en: "Call Carmen: did she talk to her husband?" }, done: false },
  { id: "vf2", prospectId: "v2", dueInHours: 4, task: { es: "Enviar información de la batería solar (solo datos aprobados)", en: "Send solar battery info (approved data only)" }, done: false },
  { id: "vf3", prospectId: "v5", dueInHours: 20, task: { es: "Coordinar demostración en Cataño", en: "Set up a demo in Cataño" }, done: false },
  { id: "vf4", prospectId: "v4", dueInHours: 72, task: { es: "Cambio de filtro y preguntar por referidos", en: "Filter change and ask for referrals" }, done: false },
];

export const VENTAS_CALLS: DemoCall[] = [
  { id: "vc1", prospectId: "v2", minutes: 5, direction: "in", at: "Ayer 6:40 PM", summary: { es: "Preguntó si la batería aguanta nevera y abanico. Quiere una visita para evaluar su casa.", en: "Asked if the battery can run the fridge and fan. Wants a visit to assess the house." } },
  { id: "vc2", prospectId: "v3", minutes: 3, direction: "out", at: "Ayer 4:10 PM", summary: { es: "Seguimiento después de la demostración. Lo va a consultar con su esposo.", en: "Follow-up after the demo. She'll discuss it with her husband." } },
  { id: "vc3", prospectId: "v4", minutes: 2, direction: "in", at: "Lun 11:00 AM", summary: { es: "Confirmó cambio de filtro para el jueves en la tarde.", en: "Confirmed filter change for Thursday afternoon." } },
];

export const VENTAS_INVENTORY: InventoryItem[] = [
  { id: "i1", name: { es: "Purificador de agua alcalina (modelo de ejemplo)", en: "Alkaline water purifier (sample model)" }, category: { es: "Purificadores", en: "Purifiers" }, stock: 3, min: 2, price: null, unit: { es: "equipo", en: "unit" } },
  { id: "i2", name: { es: "Filtro de repuesto del purificador", en: "Purifier replacement filter" }, category: { es: "Repuestos", en: "Parts" }, stock: 4, min: 6, price: null, unit: { es: "filtro", en: "filter" }, refillMonths: 6 },
  { id: "i3", name: { es: "Batería solar portátil (modelo de ejemplo)", en: "Portable solar battery (sample model)" }, category: { es: "Energía solar", en: "Solar power" }, stock: 2, min: 1, price: null, unit: { es: "equipo", en: "unit" } },
  { id: "i4", name: { es: "Placa solar para la batería", en: "Solar panel for the battery" }, category: { es: "Energía solar", en: "Solar power" }, stock: 1, min: 2, price: null, unit: { es: "placa", en: "panel" } },
  { id: "i5", name: { es: "Kit de instalación", en: "Installation kit" }, category: { es: "Repuestos", en: "Parts" }, stock: 5, min: 3, price: null, unit: { es: "kit", en: "kit" } },
];

export const VENTAS_APPOINTMENTS: Appointment[] = [
  { id: "a1", prospectId: "v1", dayOffset: 2, time: "10:00 AM", kind: "demo", place: { es: "Bayamón", en: "Bayamón" }, note: { es: "Demostración del purificador en su casa", en: "In-home purifier demo" }, confirmed: false },
  { id: "a2", prospectId: "v4", dayOffset: 1, time: "3:00 PM", kind: "filtro", place: { es: "Toa Baja", en: "Toa Baja" }, note: { es: "Cambio de filtro (6 meses)", en: "Filter change (6 months)" }, confirmed: true },
  { id: "a3", prospectId: "v2", dayOffset: 3, time: "5:30 PM", kind: "demo", place: { es: "Caguas", en: "Caguas" }, note: { es: "Evaluar la casa para la batería solar", en: "Assess the home for the solar battery" }, confirmed: false },
  { id: "a4", prospectId: "v3", dayOffset: 0, time: "6:30 PM", kind: "seguimiento", place: { es: "Guaynabo", en: "Guaynabo" }, note: { es: "Volver a enseñarlo, ahora con el esposo", en: "Show it again, now with her husband" }, confirmed: true },
];

// Catálogo que usa Axira en este perfil: precios a cotizar (los define el vendedor y la compañía).
const LIVE = "2026-01-01T00:00:00.000Z";
export const VENTAS_CATALOG = {
  status: "ok",
  items: [
    { key: "purificador-alcalino", kind: "service", name: "Purificador de agua alcalina", pricing_mode: "quote", billing_period: "one_time", regular_cents: null, promo_cents: null, promo_months: null, users_included: null, limits: {}, channels: ["whatsapp", "messenger", "instagram", "web"], valid_from: LIVE, valid_until: null },
    { key: "bateria-solar", kind: "service", name: "Batería solar", pricing_mode: "quote", billing_period: "one_time", regular_cents: null, promo_cents: null, promo_months: null, users_included: null, limits: {}, channels: ["whatsapp", "messenger", "instagram", "web"], valid_from: LIVE, valid_until: null },
    { key: "cambio-filtro", kind: "service", name: "Cambio de filtro", pricing_mode: "quote", billing_period: "one_time", regular_cents: null, promo_cents: null, promo_months: null, users_included: null, limits: {}, channels: ["whatsapp", "messenger", "instagram", "web"], valid_from: LIVE, valid_until: null },
  ],
  knowledge: [
    { topic: "product", language: "es", title: "Demostración en casa", answer: "Con gusto te hago una demostración gratis en tu casa. ¿Qué día y hora te funciona y en qué pueblo estás?", keywords: ["casa", "ensenar", "ensenarlo", "demostracion", "visita", "venir", "ver"], valid_from: LIVE, valid_until: null },
    { topic: "product", language: "es", title: "Batería solar y apagones", answer: "Depende de los equipos que quieras mantener prendidos. Para darte un dato correcto, prefiero visitarte y revisar tu casa. ¿Qué día te funciona?", keywords: ["bateria", "solar", "nevera", "apagon", "apagones", "luz", "aguanta"], valid_from: LIVE, valid_until: null },
    { topic: "product", language: "es", title: "Área de servicio", answer: "Sí, visitamos toda el área metro y alrededores. Dime tu pueblo y te digo qué días paso por allí.", keywords: ["vienen", "pueblo", "caguas", "bayamon", "area", "cataño", "donde"], valid_from: LIVE, valid_until: null },
    { topic: "product", language: "es", title: "Cambio de filtro", answer: "El cambio de filtro lo coordinamos en tu casa. ¿Te funciona esta semana?", keywords: ["filtro", "filtros", "cambio", "repuesto"], valid_from: LIVE, valid_until: null },
    { topic: "handoff", language: "es", title: "Hablar con Chris", answer: "Con gusto le aviso a Chris para que te llame.", keywords: ["chris", "persona", "llamar"], valid_from: LIVE, valid_until: null },
  ],
};

const ES = {
  title: "Axira para vendedores independientes",
  badge: "DATOS DE DEMOSTRACIÓN · VENTAS DIRECTAS",
  intro: "Así funcionaría el CRM para un vendedor que trabaja por su cuenta: purificadores de agua alcalina, baterías solares y otros equipos. Todo es de ejemplo: no se envían mensajes ni se hacen llamadas desde aquí.",
  realPrices: "Los precios se cotizan: Axira solo usa la información que tú y la compañía aprueban.",
  handoffReply: "Con gusto le aviso a Chris para que te contacte hoy mismo.",
  suggestionHandoff: "Axira propone pasar la conversación a Chris.",
  noSuggestion: "Axira no tiene una respuesta aprobada para esto; propondría pasársela a Chris.",
  quickPriceQuestion: "¿Cuánto cuesta el purificador de agua alcalina?",
  quickScheduleText: "¿Qué día y hora te funciona para enseñarte el equipo en tu casa? La demostración es gratis.",
  quickThanksText: "¡Gracias por escribirme! Cualquier pregunta, aquí estoy.",
  callNote: "En el CRM terminado las llamadas entran por tu línea y Axira las contesta cuando estás en una visita.",
  defaultCampaign: "Cambio de filtro",
  defaultCampaignMsg: "Hola {nombre}, ya le toca el cambio de filtro a tu purificador. ¿Te lo agendo esta semana?",
  campaignNote: "En el CRM terminado las campañas usan plantillas aprobadas por WhatsApp y requieren tu aprobación. Solo información autorizada por la compañía.",
  tour: [
    ["Conversaciones", "Los mensajes de WhatsApp, Facebook e Instagram llegan a una sola bandeja. Axira contesta mientras estás en una visita y tú apruebas."],
    ["Filtro de prospectos", "Axira separa a los que de verdad quieren comprar de los curiosos que llegan de los anuncios, y te dice por qué."],
    ["Prospectos", "Cada persona que conoces en la calle o en redes queda organizada por etapa: nuevo, interesado, seguimiento, cliente."],
    ["Agenda", "Tus demostraciones, instalaciones y cambios de filtro en un calendario. Axira confirma la cita y manda recordatorio."],
    ["Inventario", "Cuántos purificadores, baterías y filtros tienes. Te avisa cuando algo está bajo y quién necesita filtro."],
    ["Seguimientos", "Nadie se te queda sin llamar: el sistema te dice qué está vencido."],
    ["Llamadas", "Cada llamada queda con un resumen de lo que habló el cliente."],
    ["Campañas", "Recordatorios de cambio de filtro y promociones, solo a quien aceptó recibirlas."],
    ["Panel de ventas", "Cómo vas en el mes, de un vistazo."],
    ["Consumo", "Cuántas respuestas de Axira, minutos y preguntas llevas este mes, con aviso al 80 % y al 100 %, y tu factura estimada."],
    ["Brain", "Pregúntale a Brain cómo van tus ventas y a quién te conviene llamar hoy."],
  ] as Array<[string, string]>,
  sim: {
    script: (n: string, b: string) => [
      ["client", `¿Aló? Habla ${n}.`], ["you", `¡Hola ${n}! Le habla Chris, por su mensaje sobre el purificador (${b}).`],
      ["client", "Ah sí, quería saber cómo funciona."], ["you", "Con gusto. Lo mejor es que se lo enseñe en su casa, la demostración es gratis."],
      ["client", "¿Y cuándo puede venir?"], ["you", "Tengo espacio el sábado en la mañana. ¿Le funciona a las 10?"],
      ["client", "Sí, perfecto."], ["you", "Listo, se lo confirmo por WhatsApp con la dirección."],
    ] as Array<["client" | "you", string]>,
    tips: ["Confirma el pueblo y la mejor hora.", "Ofrece la demostración en casa.", "No prometas beneficios de salud ni ahorros que no estén por escrito.", "Agenda la cita y crea un recordatorio."],
    transferred: "Transferida a Chris.",
  },
  agenda: {
    title: "Agenda", today: "Hoy", tomorrow: "Mañana", inDays: (d: number) => `En ${d} días`,
    kinds: { demo: "Demostración", instalacion: "Instalación", filtro: "Cambio de filtro", seguimiento: "Seguimiento" } as Record<string, string>,
    confirmed: "Confirmada", pending: "Por confirmar", confirm: "Confirmar por WhatsApp (demo)", reminder: "Axira manda recordatorio el día antes.",
    newTitle: "Agendar cita", who: "Cliente", when: "Día", time: "Hora", kind: "Tipo", add: "Agendar (demostración)",
    added: (n: string) => `Cita agendada con ${n} (demostración).`, confirmedLog: (n: string) => `Cita de ${n} confirmada por WhatsApp (no enviado).`,
    days: ["Hoy", "Mañana", "En 2 días", "En 3 días", "En 4 días", "En 5 días", "En 6 días"],
  },
  inventory: {
    title: "Inventario", product: "Producto", category: "Categoría", stock: "Tienes", min: "Mínimo", price: "Precio",
    quote: "Se cotiza", low: "Bajo", ok: "Bien", sell: "Vender 1 (demo)", restock: "Recibir 1 (demo)",
    lowAlert: (n: number) => `${n} ${n === 1 ? "producto está" : "productos están"} por debajo del mínimo.`,
    refillTitle: "Recompra de filtros", refillText: "Clientes a los que Axira les recordará el cambio de filtro:",
    refillNone: "Nadie por ahora.", sold: (p: string) => `Venta registrada: ${p} (demostración).`, received: (p: string) => `Entrada registrada: ${p} (demostración).`,
    note: "En el CRM terminado cada venta descuenta del inventario y queda en la ficha del cliente.",
  },
  quality: {
    title: "Filtro de prospectos", section: "Filtro",
    intro: "Axira lee cada conversación y le da una puntuación de 0 a 100. No borra a nadie: te dice a quién llamar primero y a quién dejarle a Axira.",
    tiers: { listo: "Listo para visita", tibio: "Tibio", curioso: "Curioso", descartado: "Descartado" } as Record<string, string>,
    tierHelp: { listo: "Llámalo hoy.", tibio: "Axira le da seguimiento.", curioso: "Axira contesta sola. No gastes una visita.", descartado: "No insistir." } as Record<string, string>,
    all: "Todos", why: "Por qué", next: "Próximo paso", ask: "Axira le preguntaría", manual: "Cambiado por ti", change: "Cambiar etiqueta", auto: "Automático",
    sources: { meta_ad: "Anuncio", referido: "Referido", puerta: "Toque de puerta", organico: "Redes (sin anuncio)", web: "Web", desconocido: "Otro" } as Record<string, string>,
    silence: (h: number) => (h >= 24 ? `Sin contestar hace ${Math.floor(h / 24)} ${Math.floor(h / 24) === 1 ? "día" : "días"}` : `Último mensaje hace ${h} h`),
    adsTitle: "Cómo vienen tus anuncios", adsText: (good: number, total: number) => `De ${total} prospectos que llegaron por anuncios, ${good} ${good === 1 ? "vale" : "valen"} la pena llamar.`,
    tryTitle: "Prueba el filtro", tryHelp: "Escribe un mensaje como si fueras un prospecto y mira cómo lo clasifica.",
    tryPlaceholder: "Ej.: Vivo en Caguas, se me va la luz. ¿Pueden venir el sábado?", tryButton: "Clasificar",
    note: "En el CRM terminado esto corre solo con cada mensaje nuevo. Tú puedes cambiar la etiqueta y el filtro aprende de tus ventas.",
    simulate: "Simular respuesta del cliente", changed: (n: string, tier: string) => `${n}: etiqueta cambiada a ${tier}.`,
    readyCount: (n: number) => `${n} listos para llamar`,
  },
  usage: {
    section: "Consumo", title: "Consumo de este mes",
    intro: "El CRM cuenta cada respuesta de Axira, cada minuto y cada pregunta a Brain. El contador vuelve a cero el día 1 de cada mes.",
    meters: { axira_responses: "Respuestas de Axira (WhatsApp, Facebook, Instagram)", call_minutes: "Minutos de teléfono", axira_voice_minutes: "Minutos de Axira contestando llamadas", brain_questions: "Preguntas a Brain", meta_service_messages: "Mensajes de WhatsApp gratis de Meta" } as Record<string, string>,
    of: (u: number, i: number) => `${u.toLocaleString("es-PR")} de ${i.toLocaleString("es-PR")}`,
    levels: { ok: "Bien", aviso: "Aviso: 80 %", limite: "Llegaste al límite", exceso: "Te pasaste" } as Record<string, string>,
    add1: "Simular 1 respuesta de Axira", add50: "Simular 50 respuestas",
    alertsTitle: "Avisos enviados (demostración)", noAlerts: "Todavía ninguno. Se avisa al llegar al 80 % y al 100 %.",
    alert: (lvl: number, used: number, inc: number) => `Aviso a Chris y a AxiomAI: llegaste al ${lvl} % de tus respuestas de Axira (${used} de ${inc}).`,
    modeTitle: "Si te pasas de las 500 respuestas", modeKeep: "Axira sigue contestando y se cobra el exceso", modePause: "Axira hace una pausa y te pasa los mensajes a ti",
    paused: "Axira está en pausa: los mensajes nuevos te llegan a ti para que los contestes.",
    invoiceTitle: "Factura estimada del mes", promo: "Meses 1 a 3 (promoción)", regular: "Desde el mes 4",
    subtotal: "Subtotal", ivu: "IVU aparte.", metaNote: "Meta regala 1,000 mensajes de servicio al mes por número. Por encima de eso, se cobra lo que facture Meta.",
    note: "En el CRM terminado esto corre solo con cada mensaje y cada llamada, y la factura se cobra con Stripe.",
  },
  status: [
    ["WhatsApp real: Axira contesta en la línea de demostración 787-454-8757", true],
    ["Prospectos, agenda, inventario, seguimientos y campañas (en esta demostración)", true],
    ["Información de productos aprobada por la compañía", false],
    ["Facebook e Instagram del vendedor conectados", false],
    ["Llamadas con Axira en la línea del vendedor", false],
  ] as Array<[string, boolean]>,
};

const EN: typeof ES = {
  ...ES,
  title: "Axira for independent sales reps",
  badge: "DEMO DATA · DIRECT SALES",
  intro: "How the CRM would work for a rep who works on their own: alkaline water purifiers, solar batteries and other equipment. Everything is sample data: nothing is sent or called from here.",
  realPrices: "Prices are quoted: Axira only uses information you and the company approve.",
  handoffReply: "I'll let Chris know so he can contact you today.",
  suggestionHandoff: "Axira proposes handing the conversation to Chris.",
  noSuggestion: "Axira has no approved answer for this; it would hand it to Chris.",
  quickPriceQuestion: "How much is the alkaline water purifier?",
  quickScheduleText: "What day and time works to show you the equipment at home? The demo is free.",
  quickThanksText: "Thanks for writing! Any questions, I'm here.",
  callNote: "In the finished CRM calls come in on your line and Axira answers while you're on a visit.",
  defaultCampaign: "Filter change",
  defaultCampaignMsg: "Hi {nombre}, your purifier's filter change is due. Shall I book it this week?",
  campaignNote: "In the finished CRM campaigns use WhatsApp-approved templates and need your approval. Only company-approved information.",
  tour: [
    ["Conversations", "WhatsApp, Facebook and Instagram messages arrive in one inbox. Axira answers while you're on a visit and you approve."],
    ["Lead filter", "Axira separates people who really want to buy from the curious ones that come from ads, and tells you why."],
    ["Prospects", "Everyone you meet door to door or online is organized by stage."],
    ["Calendar", "Your demos, installs and filter changes in one calendar. Axira confirms and sends reminders."],
    ["Inventory", "How many purifiers, batteries and filters you have, with low-stock alerts and who needs a filter."],
    ["Follow-ups", "Nobody slips through: the system shows what's overdue."],
    ["Calls", "Every call is saved with a summary."],
    ["Campaigns", "Filter-change reminders and promotions, only to people who opted in."],
    ["Sales dashboard", "How your month is going, at a glance."],
    ["Usage", "How many Axira replies, minutes and questions you've used this month, with alerts at 80% and 100%, and your estimated bill."],
    ["Brain", "Ask Brain how sales are going and who to call today."],
  ],
  agenda: {
    ...ES.agenda, title: "Calendar", today: "Today", tomorrow: "Tomorrow", inDays: (d: number) => `In ${d} days`,
    kinds: { demo: "Demo", instalacion: "Installation", filtro: "Filter change", seguimiento: "Follow-up" },
    confirmed: "Confirmed", pending: "To confirm", confirm: "Confirm on WhatsApp (demo)", reminder: "Axira sends a reminder the day before.",
    newTitle: "Book appointment", who: "Client", when: "Day", time: "Time", kind: "Type", add: "Book (demo)",
    added: (n: string) => `Appointment booked with ${n} (demo).`, confirmedLog: (n: string) => `${n}'s appointment confirmed on WhatsApp (not sent).`,
    days: ["Today", "Tomorrow", "In 2 days", "In 3 days", "In 4 days", "In 5 days", "In 6 days"],
  },
  inventory: {
    ...ES.inventory, title: "Inventory", product: "Product", category: "Category", stock: "On hand", min: "Minimum", price: "Price",
    quote: "Quoted", low: "Low", ok: "OK", sell: "Sell 1 (demo)", restock: "Receive 1 (demo)",
    lowAlert: (n: number) => `${n} ${n === 1 ? "product is" : "products are"} below minimum.`,
    refillTitle: "Filter reorders", refillText: "Clients Axira will remind about their filter change:",
    refillNone: "Nobody for now.", sold: (p: string) => `Sale logged: ${p} (demo).`, received: (p: string) => `Stock received: ${p} (demo).`,
    note: "In the finished CRM each sale deducts inventory and is saved on the client's card.",
  },
  quality: {
    ...ES.quality, title: "Lead filter", section: "Filter",
    intro: "Axira reads each conversation and gives it a 0–100 score. It deletes no one: it tells you who to call first and who to leave to Axira.",
    tiers: { listo: "Ready for a visit", tibio: "Warm", curioso: "Curious", descartado: "Discarded" },
    tierHelp: { listo: "Call today.", tibio: "Axira follows up.", curioso: "Axira answers alone. Don't spend a visit.", descartado: "Don't push." },
    all: "All", why: "Why", next: "Next step", ask: "Axira would ask", manual: "Changed by you", change: "Change label", auto: "Automatic",
    sources: { meta_ad: "Ad", referido: "Referral", puerta: "Door to door", organico: "Social (no ad)", web: "Web", desconocido: "Other" },
    silence: (h: number) => (h >= 24 ? `No reply for ${Math.floor(h / 24)} ${Math.floor(h / 24) === 1 ? "day" : "days"}` : `Last message ${h} h ago`),
    adsTitle: "How your ads are doing", adsText: (good: number, total: number) => `Of ${total} prospects from ads, ${good} ${good === 1 ? "is" : "are"} worth calling.`,
    tryTitle: "Try the filter", tryHelp: "Type a message as if you were a prospect and see how it's classified.",
    tryPlaceholder: "E.g.: I live in Caguas, power keeps going out. Can you come Saturday?", tryButton: "Classify",
    note: "In the finished CRM this runs on every new message. You can change the label and the filter learns from your sales.",
    simulate: "Simulate client reply", changed: (n: string, tier: string) => `${n}: label changed to ${tier}.`,
    readyCount: (n: number) => `${n} ready to call`,
  },
  usage: {
    ...ES.usage, section: "Usage", title: "This month's usage",
    intro: "The CRM counts every Axira reply, every minute and every Brain question. The counter resets on the 1st of each month.",
    meters: { axira_responses: "Axira replies (WhatsApp, Facebook, Instagram)", call_minutes: "Phone minutes", axira_voice_minutes: "Axira answering calls (minutes)", brain_questions: "Brain questions", meta_service_messages: "Free Meta WhatsApp messages" },
    of: (u: number, i: number) => `${u.toLocaleString("en-US")} of ${i.toLocaleString("en-US")}`,
    levels: { ok: "OK", aviso: "Alert: 80%", limite: "Limit reached", exceso: "Over the limit" },
    add1: "Simulate 1 Axira reply", add50: "Simulate 50 replies",
    alertsTitle: "Alerts sent (demo)", noAlerts: "None yet. Alerts go out at 80% and 100%.",
    alert: (lvl: number, used: number, inc: number) => `Alert to Chris and AxiomAI: you reached ${lvl}% of your Axira replies (${used} of ${inc}).`,
    modeTitle: "If you go over 500 replies", modeKeep: "Axira keeps answering and the extra is billed", modePause: "Axira pauses and hands messages to you",
    paused: "Axira is paused: new messages come to you to answer.",
    invoiceTitle: "Estimated bill this month", promo: "Months 1–3 (promo)", regular: "From month 4",
    subtotal: "Subtotal", ivu: "Sales tax (IVU) extra.", metaNote: "Meta gives 1,000 free service messages per month per number. Above that, Meta's charge is billed.",
    note: "In the finished CRM this runs on every message and call, and the bill is charged with Stripe.",
  },
  status: [
    ["Real WhatsApp: Axira answers on the demo line 787-454-8757", true],
    ["Prospects, calendar, inventory, follow-ups and campaigns (in this demo)", true],
    ["Company-approved product information", false],
    ["Rep's Facebook and Instagram connected", false],
    ["Calls with Axira on the rep's line", false],
  ],
};

export const VENTAS_TEXT = { es: ES, en: EN };
