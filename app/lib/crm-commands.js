// "Habla con tu CRM": convierte una frase (escrita o dictada) en una consulta o en un plan de acciones.
// - Las consultas se contestan de una vez: no cambian nada.
// - Lo que cambia datos sale como PLAN: el CRM enseña qué va a hacer y la persona lo aprueba (o quita pasos).
// - Lo que le escribe a un cliente se marca `contactsClient` para que la pantalla lo resalte.
// - No usa IA ni servicios externos: reglas claras en español (y lo básico en inglés). Si no entiende, lo dice
//   y da ejemplos; nunca adivina un contacto cuando hay dos con el mismo nombre.
// Es independiente de la pantalla: el demo lo usa con datos de ejemplo y el CRM real lo puede usar con los suyos.

/** @typedef {"es" | "en"} Lang */
/** @typedef {{ id: string, name: string, stage: string, owner?: string | null, tier?: string | null, consent?: boolean }} CmdProspect */
/** @typedef {{ id: string, prospectId: string, dayOffset: number, time: string, kind: string, confirmed: boolean }} CmdAppointment */
/** @typedef {{ id: string, prospectId: string, dueInHours: number, task: string, done: boolean }} CmdFollowup */
/** @typedef {{ prospectId: string, lastFrom: string | null, lastText?: string, unread: number, hoursSinceClient?: number | null }} CmdThread */
/**
 * @typedef {{
 *   lang?: Lang,
 *   todayDow: number,            // 0 = domingo … 6 = sábado
 *   nowMinutes?: number,         // minutos desde la medianoche (hora de Puerto Rico)
 *   todayDate?: number,          // día del mes de hoy (solo para mostrar fechas)
 *   prospects: CmdProspect[],
 *   appointments?: CmdAppointment[],
 *   followups?: CmdFollowup[],
 *   threads?: CmdThread[],
 *   usage?: { label: string, used: number, included: number }[],
 *   lastProspectIds?: string[],  // personas de la orden anterior (para "llámala")
 *   stageWords?: Record<string, string[]>,   // etapas de este CRM y cómo se dicen (por defecto: las del demo)
 *   stageNames?: Record<string, string>,     // cómo se muestran
 *   openStages?: string[],                   // etapas que cuentan como prospecto abierto
 *   notifyOnMove?: boolean,                  // false: mover una cita no le avisa al cliente desde aquí
 *   confirmSendsMessage?: boolean,           // false: "confirmar" solo marca la cita como confirmada
 * }} CmdContext
 */
/**
 * @typedef {{ type: "move_appointment", id: string, prospectId: string, toDayOffset: number, toTime: string, from: string }
 *   | { type: "cancel_appointment", id: string, prospectId: string }
 *   | { type: "confirm_appointment", id: string, prospectId: string }
 *   | { type: "create_appointment", prospectId: string, dayOffset: number, time: string, kind: string }
 *   | { type: "set_stage", prospectId: string, stage: string }
 *   | { type: "set_tier", prospectId: string, tier: string }
 *   | { type: "create_followup", prospectId: string, dueInHours: number, dayOffset: number, minutes: number, task: string }
 *   | { type: "add_note", prospectId: string, text: string }
 *   | { type: "assign", prospectId: string, owner: string }
 *   | { type: "send_template", prospectId: string, text: string, pending?: string }
 *   | { type: "send_message", prospectId: string, text: string }} CmdAction
 */
/** @typedef {{ action: CmdAction, label: string, contactsClient: boolean }} PlanStep */
/**
 * @typedef {{ n: number, prospectId: string, name: string, stage: string, label: string, prioridad: "alta" | "media" | "baja",
 *   evidencia: string, siguiente: string | null, byOwner: boolean }} AnswerContact
 */
/**
 * @typedef {{ kind: "answer", title: string, lines: string[], contacts?: AnswerContact[], open?: string, call?: { mode: "axira" | "empresa", goal: string } }
 *   | { kind: "plan", title: string, steps: PlanStep[], warnings: string[] }
 *   | { kind: "unknown", title: string, lines: string[] }} CmdResult
 */

const WEEKDAYS_ES = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const WEEKDAYS_EN = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const SHOW_DAYS = { es: ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"], en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] };

const STAGE_WORDS = {
  nuevo: ["nuevo", "nueva", "new"],
  interesado: ["interesado", "interesada", "interesados", "interested"],
  seguimiento: ["seguimiento", "follow up", "follow-up"],
  cliente: ["cliente", "clienta", "client", "customer", "vendido", "vendida", "cerrado", "cerrada", "won"],
  perdido: ["perdido", "perdida", "lost"],
};
const TIER_WORDS = {
  listo: ["listo", "lista", "caliente", "ready", "hot"],
  tibio: ["tibio", "tibia", "warm"],
  curioso: ["curioso", "curiosa", "curious"],
  descartado: ["descartado", "descartada", "discarded"],
};
const KIND_WORDS = {
  demo: ["demostracion", "demo", "visita"],
  instalacion: ["instalacion", "installation", "instalar"],
  filtro: ["cambio de filtro", "filtro", "filter"],
  seguimiento: ["seguimiento", "follow up"],
};

// Verbos que empiezan una orden nueva: sirven para partir "haz esto y haz aquello".
const VERBS = ["resume", "resumeme", "resumir", "dime", "muestrame", "ensename", "enseñame", "pasa", "pasale", "mueve", "muevele", "reprograma", "reprogramale",
  "cambia", "cambiale", "marca", "marcale", "pon", "ponle", "recuerdame", "recordarme", "agenda", "agendale", "cancela", "cancelale", "confirma", "confirmale",
  "anota", "anotale", "asigna", "asignale", "escribele", "mandale", "enviale", "envia", "manda", "quien", "quienes", "cuantos", "cuanto", "que", "lista",
  "show", "list", "move", "reschedule", "cancel", "confirm", "mark", "remind", "book", "note", "assign", "text", "send", "who", "summarize", "how"];

/** Minúsculas sin acentos; conserva ":" para las horas. */
export function norm(text) {
  return String(text ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}\s:]/gu, " ").replace(/\s+/g, " ").trim();
}
const has = (t, words) => words.some((w) => new RegExp(`(^|\\s)${w}(\\s|$)`).test(t));
const PRONOUN = /\b\w+(arla|arlo|arle|erla|erlo|erle|irla|irlo|irle|ala|alo|ale|ela|elo|ele|ile)\b|\ba (ella|el)\b|\b(her|him|them)\b/;
const plain = (name) => norm(String(name).replace(/\(.*?\)/g, ""));

/** Parte una frase en órdenes: "resume los interesados y pasa las citas de mañana al jueves". */
export function splitCommands(text) {
  const parts = String(text ?? "").split(/\s*(?:;|\.\s|\n)\s*/).filter(Boolean);
  const out = [];
  for (const part of parts) {
    const words = part.split(/\s+/);
    let cur = [];
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const next = norm(words[i + 1] ?? "");
      if ((norm(w) === "y" || norm(w) === "and" || /,$/.test(w)) && cur.length && VERBS.includes(next.split(" ")[0])) {
        if (/,$/.test(w)) cur.push(w.slice(0, -1));
        out.push(cur.join(" ")); cur = []; continue;
      }
      cur.push(w);
    }
    if (cur.length) out.push(cur.join(" "));
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

// ---------- horas y días ----------
export function timeToMinutes(time) {
  const m = String(time).trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
  if (!m) return null;
  let h = Number(m[1]) % 12; const min = Number(m[2]);
  if (m[3]) { if (m[3].toLowerCase() === "pm") h += 12; } else h = Number(m[1]);
  return h * 60 + min;
}
export function minutesToTime(total) {
  const h = Math.floor(total / 60) % 24, m = total % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** Busca una hora en el texto: "a las 10", "10:30", "3 pm", "3 de la tarde", "mediodía". */
export function parseTime(t) {
  if (has(t, ["mediodia", "noon"])) return 12 * 60;
  const m = t.match(/(?:a las?|at|para las?)\s+(\d{1,2})(?::(\d{2}))?(?:\s*(am|pm|a m|p m|de la manana|de la tarde|de la noche|en la manana|en la tarde|en la noche))?/)
    || t.match(/(?:^|\s)(\d{1,2}):(\d{2})(?:\s*(am|pm|a m|p m|de la manana|de la tarde|de la noche))?/)
    || t.match(/(?:^|\s)(\d{1,2})()\s*(am|pm|a m|p m|de la manana|de la tarde|de la noche)/);
  if (!m) return null;
  let h = Number(m[1]); const min = m[2] ? Number(m[2]) : 0;
  if (h > 23 || min > 59) return null;
  const suffix = (m[3] ?? "").replace(/\s/g, "");
  if (/pm|tarde|noche/.test(suffix) && h < 12) h += 12;
  else if (/am|manana/.test(suffix) && h === 12) h = 0;
  else if (!suffix && h >= 1 && h <= 7) h += 12; // "a las 3" en un negocio es de la tarde
  return h * 60 + min;
}

/** Días desde hoy para "hoy", "mañana", "pasado mañana", "el jueves", "en 3 días". Devuelve todos los que aparecen, en orden. */
export function parseDays(t, todayDow) {
  /** @type {{ at: number, offset: number }[]} */
  const found = [];
  const add = (re, offset) => { for (const m of t.matchAll(re)) found.push({ at: m.index ?? 0, offset }); };
  add(/(^|\s)pasado manana(\s|$)/g, 2);
  // "mañana" como día (no "de/por la mañana").
  for (const m of t.matchAll(/(^|\s)manana(\s|$)/g)) {
    const before = t.slice(0, m.index ?? 0);
    if (/(^|\s)(pasado|la|en la|por la|de la)$/.test(before.trim())) continue;
    found.push({ at: m.index ?? 0, offset: 1 });
  }
  add(/(^|\s)tomorrow(\s|$)/g, 1);
  add(/(^|\s)(hoy|today)(\s|$)/g, 0);
  for (const names of [WEEKDAYS_ES, WEEKDAYS_EN]) {
    names.forEach((d, dow) => {
      for (const m of t.matchAll(new RegExp(`(^|\\s)${d}(\\s|$)`, "g"))) {
        let off = (dow - todayDow + 7) % 7;
        if (off === 0) off = 7; // "el jueves" dicho un jueves = el de la semana que viene
        found.push({ at: m.index ?? 0, offset: off });
      }
    });
  }
  add(/(^|\s)en (\d+) dias?(\s|$)/g, -1);
  for (const f of found) if (f.offset === -1) {
    const m = t.slice(f.at).match(/en (\d+) dias?/); f.offset = m ? Number(m[1]) : 0;
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.offset);
}

/** "a el jueves" → "al jueves", "de el lunes" → "del lunes". */
export const prepDay = (prep, label) => `${prep} ${label}`.replace(/^a el /, "al ").replace(/^de el /, "del ");

/** Nombre del día para mostrar: "hoy", "mañana", "jueves". */
export function dayLabel(offset, todayDow, lang = "es") {
  if (offset === 0) return lang === "en" ? "today" : "hoy";
  if (offset === 1) return lang === "en" ? `tomorrow (${SHOW_DAYS.en[(todayDow + 1) % 7]})` : `mañana (${SHOW_DAYS.es[(todayDow + 1) % 7]})`;
  const name = SHOW_DAYS[lang][(todayDow + offset) % 7];
  return offset >= 7 ? (lang === "en" ? `next ${name}` : `el ${name} de la semana que viene`) : (lang === "en" ? name : `el ${name}`);
}

// ---------- contactos ----------
/** Contactos nombrados en el texto. Si un nombre de pila coincide con dos personas, lo marca como ambiguo. */
export function findProspects(t, prospects) {
  /** @type {CmdProspect[]} */ const hits = [];
  /** @type {string[]} */ const ambiguous = [];
  const taken = new Set();
  // Primero nombres completos.
  for (const p of prospects) {
    const full = plain(p.name);
    if (full && new RegExp(`(^|\\s)${full}(\\s|$)`).test(t)) { hits.push(p); taken.add(full.split(" ")[0]); }
  }
  const byFirst = new Map();
  for (const p of prospects) { const f = plain(p.name).split(" ")[0]; if (f) byFirst.set(f, [...(byFirst.get(f) ?? []), p]); }
  for (const [first, list] of byFirst) {
    if (taken.has(first) || first.length < 3) continue;
    if (!new RegExp(`(^|\\s)${first}(\\s|$)`).test(t)) continue;
    if (list.length === 1) { if (!hits.includes(list[0])) hits.push(list[0]); } else ambiguous.push(first);
  }
  return { hits: hits.sort((a, b) => t.indexOf(plain(a.name).split(" ")[0]) - t.indexOf(plain(b.name).split(" ")[0])), ambiguous };
}

function wordValue(t, table) {
  for (const [key, words] of Object.entries(table)) if (has(t, words)) return key;
  return null;
}

// ---------- textos ----------
const TX = {
  es: {
    stage: { nuevo: "Nuevo", interesado: "Interesado", seguimiento: "Seguimiento", cliente: "Cliente", perdido: "Perdido" },
    tier: { listo: "Listo para visita", tibio: "Tibio", curioso: "Curioso", descartado: "Descartado" },
    kind: { demo: "demostración", instalacion: "instalación", filtro: "cambio de filtro", seguimiento: "seguimiento" },
    noneFound: "No encontré a nadie con ese nombre.",
    ambiguous: (n) => `Hay más de un contacto que se llama ${n}. Dime el apellido.`,
    unknownTitle: "No entendí esa orden",
    examples: [
      "«Resume los interesados de esta semana»",
      "«¿Quién me escribió y no le he contestado?»",
      "«Pasa las citas de mañana al jueves»",
      "«Mueve la cita de Luis al viernes a las 2»",
      "«Marca a Wanda como tibia y recuérdame llamarla mañana a las 10»",
      "«Agéndale una demostración a Kevin el sábado a las 11»",
      "«¿Cuánto llevo de consumo?»",
    ],
  },
  en: {
    stage: { nuevo: "New", interesado: "Interested", seguimiento: "Follow-up", cliente: "Client", perdido: "Lost" },
    tier: { listo: "Ready for a visit", tibio: "Warm", curioso: "Curious", descartado: "Discarded" },
    kind: { demo: "demo", instalacion: "installation", filtro: "filter change", seguimiento: "follow-up" },
    noneFound: "I couldn't find anyone by that name.",
    ambiguous: (n) => `More than one contact is named ${n}. Tell me the last name.`,
    unknownTitle: "I didn't understand that",
    examples: [
      "“Summarize this week's interested leads”",
      "“Who wrote and hasn't been answered?”",
      "“Move tomorrow's appointments to Thursday”",
      "“Move Luis's appointment to Friday at 2”",
      "“Mark Wanda as warm and remind me to call her tomorrow at 10”",
      "“Book a demo with Kevin on Saturday at 11”",
      "“How much usage do I have?”",
    ],
  },
};
const short = (name) => String(name).replace(/\s*\(.*?\)\s*/g, "").trim();

// ---------- intérprete ----------
/**
 * Interpreta una frase completa (puede traer varias órdenes) y une los resultados.
 * @param {string} text
 * @param {CmdContext} ctx
 * @returns {CmdResult[]}
 */
export function interpretCommand(text, ctx) {
  const parts = splitCommands(text);
  if (!parts.length) return [];
  /** @type {string[]} */ let last = [];
  const results = parts.map((p) => {
    const r = interpretOne(p, { ...ctx, lastProspectIds: last });
    const { hits } = findProspects(norm(p), ctx.prospects ?? []);
    if (hits.length) last = hits.map((h) => h.id);
    return r;
  });
  // Junta todos los pasos en un solo plan para aprobarlos de una vez; las consultas van aparte.
  const plans = /** @type {Extract<CmdResult, {kind:"plan"}>[]} */ (results.filter((r) => r.kind === "plan"));
  const rest = results.filter((r) => r.kind !== "plan");
  if (plans.length <= 1) return [...rest, ...plans];
  const lang = ctx.lang ?? "es";
  return [...rest, { kind: "plan", title: lang === "en" ? "This is what I'll do" : "Esto es lo que voy a hacer",
    steps: plans.flatMap((p) => p.steps), warnings: plans.flatMap((p) => p.warnings) }];
}

/** @param {string} raw @param {CmdContext} ctx @returns {CmdResult} */
export function interpretOne(raw, ctx) {
  const lang = ctx.lang ?? "es";
  const L = TX[lang];
  const t = norm(raw);
  const prospects = ctx.prospects ?? [];
  const appts = ctx.appointments ?? [];
  const name = (id) => short(prospects.find((p) => p.id === id)?.name ?? id);
  let { hits, ambiguous } = findProspects(t, prospects);
  // "llámala", "escríbele", "a ella": se refiere a la persona de la orden anterior.
  if (!hits.length && !ambiguous.length && ctx.lastProspectIds?.length && PRONOUN.test(t)) hits = prospects.filter((p) => ctx.lastProspectIds?.includes(p.id));
  const days = parseDays(t, ctx.todayDow);
  const time = parseTime(t);
  const unknown = () => ({ kind: /** @type {"unknown"} */ ("unknown"), title: L.unknownTitle, lines: [lang === "en" ? "Try something like:" : "Prueba algo así:", ...L.examples] });
  const needPerson = () => ambiguous.length ? { kind: /** @type {"unknown"} */ ("unknown"), title: L.ambiguous(ambiguous[0]), lines: [] }
    : { kind: /** @type {"unknown"} */ ("unknown"), title: L.noneFound, lines: [] };
  const plan = (steps, warnings = []) => ({ kind: /** @type {"plan"} */ ("plan"), title: lang === "en" ? "This is what I'll do" : "Esto es lo que voy a hacer", steps, warnings });
  const answer = (title, lines) => ({ kind: /** @type {"answer"} */ ("answer"), title, lines });
  const stageName = (k) => ctx.stageNames?.[k] ?? L.stage[k] ?? k;
  const kindName = (k) => L.kind[k] ?? k;
  const aboutAppointments = has(t, ["cita", "citas", "appointment", "appointments", "visita", "visitas", "demostracion", "demostraciones", "agenda"]);

  // Ayuda
  if (has(t, ["ayuda", "help"]) || /que (puedes|sabes) hacer|what can you do/.test(t)) return unknown();

  // ---- Citas: mover / reprogramar ----
  if (aboutAppointments && has(t, ["pasa", "pasale", "mueve", "muevele", "reprograma", "reprogramale", "cambia", "cambiale", "move", "reschedule", "mover", "pasar"])) {
    let source = appts;
    let target = null;
    if (hits.length) {
      source = appts.filter((a) => hits.some((h) => h.id === a.prospectId));
      target = days.length ? days[days.length - 1] : null;
      if (!source.length) return answer(lang === "en" ? "No appointment to move" : "No hay cita que mover", [hits.map((h) => short(h.name)).join(", ") + (lang === "en" ? " has no appointment." : " no tiene cita.")]);
    } else if (days.length >= 2) {
      source = appts.filter((a) => a.dayOffset === days[0]);
      target = days[days.length - 1];
      if (!source.length) return answer(lang === "en" ? "No appointments that day" : "No hay citas ese día", [lang === "en" ? `There are no appointments ${dayLabel(days[0], ctx.todayDow, lang)}.` : `No hay citas ${dayLabel(days[0], ctx.todayDow, lang)}.`]);
    } else if (ambiguous.length) return needPerson();
    if (target === null && time === null) return answer(lang === "en" ? "When to?" : "¿Para cuándo?", [lang === "en" ? "Tell me the new day or time, e.g. “to Thursday at 10”." : "Dime el día o la hora nueva, por ejemplo «al jueves a las 10»."]);
    const warnings = [];
    const steps = source.map((a) => {
      const toDay = target ?? a.dayOffset;
      const toTime = time !== null ? minutesToTime(time) : a.time;
      const clash = appts.find((o) => o.id !== a.id && !source.includes(o) && o.dayOffset === toDay && o.time === toTime);
      if (clash) warnings.push(lang === "en" ? `${name(clash.prospectId)} already has ${toTime} ${dayLabel(toDay, ctx.todayDow, lang)}.` : `${name(clash.prospectId)} ya tiene las ${toTime} ${dayLabel(toDay, ctx.todayDow, lang)}.`);
      const from = `${dayLabel(a.dayOffset, ctx.todayDow, lang)} ${a.time}`;
      return { action: /** @type {CmdAction} */ ({ type: "move_appointment", id: a.id, prospectId: a.prospectId, toDayOffset: toDay, toTime, from }),
        label: lang === "en" ? `Move ${name(a.prospectId)}'s ${kindName(a.kind)} from ${from} to ${dayLabel(toDay, ctx.todayDow, lang)} at ${toTime}`
          : `Mover la cita de ${name(a.prospectId)} (${kindName(a.kind)}) ${prepDay("de", from)} ${prepDay("a", dayLabel(toDay, ctx.todayDow, lang))} a las ${toTime}`, contactsClient: false };
    });
    warnings.push(ctx.notifyOnMove === false
      ? (lang === "en" ? "Remember to tell the client the new time: nothing is sent from here." : "Recuerda avisarle al cliente la nueva hora: desde aquí no se le envía nada.")
      : (lang === "en" ? "Axira will let each client know about the new time once you approve." : "Al aprobar, Axira le avisa a cada cliente la nueva hora."));
    return plan(steps, warnings);
  }

  // ---- Citas: cancelar / confirmar ----
  if (aboutAppointments && has(t, ["cancela", "cancelale", "cancel", "borra", "elimina", "quita"])) {
    const source = hits.length ? appts.filter((a) => hits.some((h) => h.id === a.prospectId)) : days.length ? appts.filter((a) => a.dayOffset === days[0]) : [];
    if (!source.length) return hits.length || days.length ? answer(lang === "en" ? "Nothing to cancel" : "No hay nada que cancelar", []) : needPerson();
    return plan(source.map((a) => ({ action: { type: "cancel_appointment", id: a.id, prospectId: a.prospectId },
      label: lang === "en" ? `Cancel ${name(a.prospectId)}'s appointment (${dayLabel(a.dayOffset, ctx.todayDow, lang)} ${a.time})` : `Cancelar la cita de ${name(a.prospectId)} (${dayLabel(a.dayOffset, ctx.todayDow, lang)} ${a.time})`, contactsClient: false })));
  }
  if (aboutAppointments && has(t, ["confirma", "confirmale", "confirm"])) {
    const source = (hits.length ? appts.filter((a) => hits.some((h) => h.id === a.prospectId)) : days.length ? appts.filter((a) => a.dayOffset === days[0]) : appts).filter((a) => !a.confirmed);
    if (!source.length) return answer(lang === "en" ? "All set" : "Todo confirmado", [lang === "en" ? "Those appointments are already confirmed." : "Esas citas ya están confirmadas."]);
    return plan(source.map((a) => ({ action: { type: "confirm_appointment", id: a.id, prospectId: a.prospectId },
      label: ctx.confirmSendsMessage === false
        ? (lang === "en" ? `Mark ${name(a.prospectId)}'s appointment as confirmed (${dayLabel(a.dayOffset, ctx.todayDow, lang)} ${a.time})` : `Marcar confirmada la cita de ${name(a.prospectId)} (${dayLabel(a.dayOffset, ctx.todayDow, lang)} ${a.time})`)
        : (lang === "en" ? `Ask ${name(a.prospectId)} on WhatsApp to confirm ${dayLabel(a.dayOffset, ctx.todayDow, lang)} ${a.time}` : `Pedirle a ${name(a.prospectId)} por WhatsApp que confirme ${dayLabel(a.dayOffset, ctx.todayDow, lang)} a las ${a.time}`),
      contactsClient: ctx.confirmSendsMessage !== false })));
  }

  // ---- Citas: crear ----
  if (has(t, ["agendale", "agendala", "agendalo", "agendar", "book", "coordina", "coordinale"]) || /^agenda\s/.test(t) || (aboutAppointments && has(t, ["haz", "hazle", "crea", "creale", "ponle"]))) {
    if (!hits.length) return needPerson();
    if (!days.length || time === null) return answer(lang === "en" ? "When?" : "¿Cuándo?", [lang === "en" ? "Tell me the day and time, e.g. “Saturday at 11”." : "Dime el día y la hora, por ejemplo «el sábado a las 11»."]);
    const kind = wordValue(t, KIND_WORDS) ?? "demo";
    const day = days[days.length - 1]; const tm = minutesToTime(time);
    const warnings = appts.filter((a) => a.dayOffset === day && a.time === tm).map((a) => lang === "en" ? `${name(a.prospectId)} already has that time.` : `${name(a.prospectId)} ya tiene esa hora.`);
    return plan(hits.map((h) => ({ action: { type: "create_appointment", prospectId: h.id, dayOffset: day, time: tm, kind },
      label: lang === "en" ? `Book a ${kindName(kind)} with ${short(h.name)} ${dayLabel(day, ctx.todayDow, lang)} at ${tm}` : `Agendar ${kindName(kind)} con ${short(h.name)} ${dayLabel(day, ctx.todayDow, lang)} a las ${tm}`, contactsClient: false })), warnings);
  }

  // ---- Recordatorios / seguimientos ----
  if (has(t, ["recuerdame", "recordarme", "recordatorio", "remind"])) {
    if (!hits.length) return needPerson();
    const day = days.length ? days[days.length - 1] : 0;
    const at = time ?? (day === 0 ? Math.min((ctx.nowMinutes ?? 9 * 60) + 60, 20 * 60) : 9 * 60);
    const dueInHours = Math.max(0, Math.round((day * 24 * 60 + at - (ctx.nowMinutes ?? 9 * 60)) / 60));
    const what = raw.replace(/^.*?(recu[eé]rdame|recordarme|remind me( to)?)\s*/i, "")
      .replace(/\b(pasado\s+)?ma[ñn]ana\b|\bhoy\b|\btoday\b|\btomorrow\b|\b(el\s+)?(lunes|martes|mi[ée]rcoles|jueves|viernes|s[áa]bado|domingo)\b|\b(en|por|de)\s+la\s+(ma[ñn]ana|tarde|noche)\b|\b(a\s+las?|at)\s+\d{1,2}(:\d{2})?(\s*(am|pm|a\.?\s?m\.?|p\.?\s?m\.?))?/gi, " ")
      .replace(/\s+/g, " ").replace(/^(que|de|to)\s+/i, "").trim();
    return plan(hits.map((h) => {
      const task = (what || (lang === "en" ? "Follow up" : "Dar seguimiento")).replace(/\b(la|lo|le)\b$/i, "").trim();
      const shown = !new RegExp(short(h.name).split(" ")[0], "i").test(task)
        ? `${task.replace(/(ar|er|ir)(la|lo|le)\b/i, "$1")} ${lang === "en" ? "" : "a "}${short(h.name)}`.replace(/\s+/g, " ") : task;
      return { action: { type: "create_followup", prospectId: h.id, dueInHours, dayOffset: day, minutes: at, task: shown.charAt(0).toUpperCase() + shown.slice(1) },
        label: lang === "en" ? `Reminder ${dayLabel(day, ctx.todayDow, lang)} at ${minutesToTime(at)}: ${shown}` : `Recordatorio ${dayLabel(day, ctx.todayDow, lang)} a las ${minutesToTime(at)}: ${shown}`, contactsClient: false };
    }));
  }

  // ---- Notas ----
  if (has(t, ["anota", "anotale", "nota", "apunta", "note"])) {
    if (!hits.length) return needPerson();
    const text = raw.replace(/^.*?(an[oó]ta(le)?|nota|apunta|note)\s*(a|en|para|that|for)?\s*/i, "").replace(new RegExp(short(hits[0].name).split(" ")[0], "i"), "").replace(/^[\s:,\-]+/, "").replace(/^(que|that)\s+/i, "").trim();
    if (!text) return answer(lang === "en" ? "What should I note?" : "¿Qué anoto?", []);
    return plan([{ action: { type: "add_note", prospectId: hits[0].id, text }, label: lang === "en" ? `Note on ${short(hits[0].name)}: “${text}”` : `Nota en ${short(hits[0].name)}: «${text}»`, contactsClient: false }]);
  }

  // ---- Asignar ----
  if (has(t, ["asigna", "asignale", "assign"])) {
    if (!hits.length) return needPerson();
    const m = raw.match(/\b(?:a|to)\s+([A-ZÁÉÍÓÚÑ][\p{L}]+)\s*$/u);
    if (!m) return answer(lang === "en" ? "To whom?" : "¿A quién se lo asigno?", []);
    const owner = m[1];
    return plan(hits.filter((h) => short(h.name).split(" ")[0] !== owner).map((h) => ({ action: { type: "assign", prospectId: h.id, owner }, label: lang === "en" ? `Assign ${short(h.name)} to ${owner}` : `Asignar ${short(h.name)} a ${owner}`, contactsClient: false })));
  }

  // ---- Mensajes al cliente ----
  if (has(t, ["escribele", "mandale", "enviale", "dile", "text", "message", "send"]) && !has(t, ["quien", "who"])) {
    if (!hits.length) return needPerson();
    const m = raw.match(/\b(?:que|that|saying)\s+(.+)$/i);
    if (!m) return answer(lang === "en" ? "What should I say?" : "¿Qué le digo?", [lang === "en" ? "E.g. “text Wanda that I'll be there at 3”." : "Por ejemplo: «escríbele a Wanda que llego a las 3»."]);
    const body = m[1].trim().replace(/^./, (c) => c.toUpperCase());
    const warnings = hits.filter((h) => h.consent === false).map((h) => lang === "en" ? `${short(h.name)} asked not to get promotions: keep it about the appointment.` : `${short(h.name)} pidió no recibir promociones: que sea solo sobre la cita.`);
    return plan(hits.map((h) => ({ action: { type: "send_message", prospectId: h.id, text: body }, label: lang === "en" ? `Send ${short(h.name)}: “${body}”` : `Enviarle a ${short(h.name)}: «${body}»`, contactsClient: true })), warnings);
  }

  // ---- Etapa o etiqueta ----
  const stage = wordValue(t, ctx.stageWords ?? STAGE_WORDS);
  const tier = wordValue(t, TIER_WORDS);
  const changeVerb = has(t, ["pasa", "pasale", "pasalo", "pasala", "mueve", "muevelo", "muevela", "cambia", "cambiale", "marca", "marcale", "marcalo", "marcala", "pon", "ponle", "ponlo", "ponla", "mark", "set", "move"]);
  if (changeVerb && (stage || tier) && !has(t, ["quien", "quienes", "cuantos", "who"])) {
    if (!hits.length) return needPerson();
    const steps = hits.map((h) => tier
      ? { action: /** @type {CmdAction} */ ({ type: "set_tier", prospectId: h.id, tier }), label: lang === "en" ? `Label ${short(h.name)} as “${L.tier[tier]}”` : `Marcar a ${short(h.name)} como «${L.tier[tier]}»`, contactsClient: false }
      : { action: /** @type {CmdAction} */ ({ type: "set_stage", prospectId: h.id, stage: /** @type {string} */ (stage) }), label: lang === "en" ? `Move ${short(h.name)} to “${stageName(/** @type {string} */ (stage))}”` : `Pasar a ${short(h.name)} a «${stageName(/** @type {string} */ (stage))}»`, contactsClient: false });
    return plan(steps);
  }

  // ================= CONSULTAS =================
  const threads = ctx.threads ?? [];
  // Sin contestar
  if (/(sin (respuesta|contestar|responder)|no (le )?he (contestado|respondido)|no (les )?he contestado|pendientes? de (contestar|respuesta)|unanswered|no reply|haven t (answered|replied))/.test(t)) {
    const list = threads.filter((th) => th.lastFrom === "client" || th.unread > 0)
      .sort((a, b) => (b.hoursSinceClient ?? 0) - (a.hoursSinceClient ?? 0));
    if (!list.length) return answer(lang === "en" ? "You're all caught up" : "Estás al día", [lang === "en" ? "Every conversation has a reply." : "Todas las conversaciones tienen respuesta."]);
    return answer(lang === "en" ? `${list.length} waiting for a reply` : `${list.length} esperando respuesta`, list.map((th) => {
      const p = prospects.find((x) => x.id === th.prospectId);
      const wait = th.hoursSinceClient != null ? (lang === "en" ? ` · waiting ${th.hoursSinceClient} h` : ` · lleva ${th.hoursSinceClient} h`) : "";
      return `${short(p?.name ?? th.prospectId)}${p?.tier ? ` (${L.tier[p.tier] ?? p.tier})` : ""}${wait}${th.lastText ? ` — «${th.lastText.slice(0, 70)}${th.lastText.length > 70 ? "…" : ""}»` : ""}`;
    }));
  }

  // Citas de un día / de la semana
  if ((aboutAppointments || /que tengo|what do i have|what s on/.test(t)) && !hits.length) {
    const sel = days.length ? appts.filter((a) => a.dayOffset === days[0]) : appts.filter((a) => a.dayOffset <= 6);
    const sorted = [...sel].sort((a, b) => a.dayOffset - b.dayOffset || (timeToMinutes(a.time) ?? 0) - (timeToMinutes(b.time) ?? 0));
    const when = days.length ? dayLabel(days[0], ctx.todayDow, lang) : (lang === "en" ? "this week" : "esta semana");
    if (!sorted.length) return answer(lang === "en" ? `No appointments ${when}` : `No hay citas ${when}`, []);
    return answer(lang === "en" ? `${sorted.length} appointment(s) ${when}` : `${sorted.length} cita${sorted.length === 1 ? "" : "s"} ${when}`,
      sorted.map((a) => `${days.length ? "" : dayLabel(a.dayOffset, ctx.todayDow, lang) + " · "}${a.time} · ${name(a.prospectId)} · ${kindName(a.kind)}${a.confirmed ? (lang === "en" ? " ✓" : " ✓ confirmada") : (lang === "en" ? " (to confirm)" : " (por confirmar)")}`));
  }

  // Seguimientos
  if (has(t, ["seguimientos", "pendientes", "atrasados", "atrasado", "tareas", "follow ups", "followups", "tasks", "overdue", "recordatorios"])) {
    const list = (ctx.followups ?? []).filter((f) => !f.done).sort((a, b) => a.dueInHours - b.dueInHours);
    const late = list.filter((f) => f.dueInHours < 0);
    const shown = has(t, ["atrasados", "atrasado", "overdue"]) ? late : list;
    if (!shown.length) return answer(lang === "en" ? "Nothing pending" : "Nada pendiente", []);
    return answer(lang === "en" ? `${shown.length} pending (${late.length} overdue)` : `${shown.length} pendiente${shown.length === 1 ? "" : "s"} (${late.length} atrasado${late.length === 1 ? "" : "s"})`,
      shown.map((f) => `${f.dueInHours < 0 ? "⚠ " : ""}${name(f.prospectId)} · ${f.task}${f.dueInHours < 0 ? (lang === "en" ? ` · ${-f.dueInHours} h late` : ` · atrasado ${-f.dueInHours} h`) : (lang === "en" ? ` · in ${f.dueInHours} h` : ` · en ${f.dueInHours} h`)}`));
  }

  // Consumo
  if (has(t, ["consumo", "uso", "mensajes", "minutos", "usage", "minutes"]) && (ctx.usage ?? []).length) {
    return answer(lang === "en" ? "Usage this month" : "Consumo de este mes", (ctx.usage ?? []).map((u) => `${u.label}: ${u.used} / ${u.included} (${Math.round((u.used / Math.max(1, u.included)) * 100)} %)`));
  }

  // Ficha de una persona
  if (hits.length && /(que paso|como va|como esta|info|ficha|resumen de|dime de|what about|how is|status of|^\S+$)/.test(t)) {
    return answer(short(hits[0].name), personLines(hits[0], ctx, lang));
  }

  // Resumen de interesados / a quién llamar
  if (has(t, ["interesados", "interesadas", "interesado", "prospectos", "listos", "calientes", "llamar primero", "leads", "interested", "pipeline", "resume", "resumeme", "resumen", "summarize"]) || /a quien (llamo|visito)|who should i call/.test(t)) {
    const onlyReady = has(t, ["listos", "calientes", "ready", "hot"]) || /a quien (llamo|visito)|who should i call/.test(t);
    const order = { listo: 0, tibio: 1, curioso: 2, descartado: 3 };
    const open = ctx.openStages ?? ["nuevo", "interesado", "seguimiento"];
    const list = prospects.filter((p) => onlyReady ? p.tier === "listo" : open.includes(p.stage) && p.tier !== "descartado")
      .sort((a, b) => (order[a.tier ?? "tibio"] ?? 1) - (order[b.tier ?? "tibio"] ?? 1));
    if (!list.length) return answer(lang === "en" ? "Nobody right now" : "Nadie por ahora", onlyReady && !prospects.some((p) => p.tier) ? [lang === "en" ? "This CRM doesn't score leads yet." : "Este CRM todavía no tiene el filtro de prospectos."] : []);
    if (!list.some((p) => p.tier)) {
      const byStage = Object.entries(list.reduce((m, p) => ({ ...m, [p.stage]: (m[p.stage] ?? 0) + 1 }), /** @type {Record<string, number>} */ ({}))).map(([k, n]) => `${n} ${stageName(k).toLowerCase()}`).join(", ");
      return answer(lang === "en" ? `${list.length} open leads: ${byStage}` : `${list.length} prospectos abiertos: ${byStage}`, list.slice(0, 25).map((p) => {
        const ap = appts.find((a) => a.prospectId === p.id);
        return `${short(p.name)} · ${stageName(p.stage)}${ap ? (lang === "en" ? ` · appt ${dayLabel(ap.dayOffset, ctx.todayDow, lang)} ${ap.time}` : ` · cita ${dayLabel(ap.dayOffset, ctx.todayDow, lang)} ${ap.time}`) : ""}`;
      }).concat(list.length > 25 ? [lang === "en" ? `…and ${list.length - 25} more` : `…y ${list.length - 25} más`] : []));
    }
    const counts = Object.entries(list.reduce((m, p) => ({ ...m, [p.tier ?? "tibio"]: (m[p.tier ?? "tibio"] ?? 0) + 1 }), /** @type {Record<string, number>} */ ({})))
      .map(([k, n]) => `${n} ${String(L.tier[k] ?? k).toLowerCase()}`).join(", ");
    return answer(lang === "en" ? `${list.length} open leads: ${counts}` : `${list.length} prospectos abiertos: ${counts}`, list.map((p) => {
      const ap = appts.find((a) => a.prospectId === p.id);
      return `${short(p.name)} · ${stageName(p.stage)}${p.tier ? ` · ${L.tier[p.tier] ?? p.tier}` : ""}${ap ? (lang === "en" ? ` · appt ${dayLabel(ap.dayOffset, ctx.todayDow, lang)} ${ap.time}` : ` · cita ${dayLabel(ap.dayOffset, ctx.todayDow, lang)} ${ap.time}`) : ""}`;
    }));
  }

  if (hits.length) return answer(short(hits[0].name), personLines(hits[0], ctx, lang));
  if (ambiguous.length) return needPerson();
  return unknown();
}

function personLines(p, ctx, lang) {
  const L = TX[lang];
  const lines = [`${lang === "en" ? "Stage" : "Etapa"}: ${ctx.stageNames?.[p.stage] ?? L.stage[p.stage] ?? p.stage}${p.tier ? ` · ${L.tier[p.tier] ?? p.tier}` : ""}${p.owner ? ` · ${lang === "en" ? "owner" : "lo atiende"} ${p.owner}` : ""}`];
  const th = (ctx.threads ?? []).find((x) => x.prospectId === p.id);
  if (th?.lastText) lines.push(`${lang === "en" ? "Last message" : "Último mensaje"}: «${th.lastText.slice(0, 90)}»${th.lastFrom === "client" ? (lang === "en" ? " (no reply yet)" : " (sin contestar)") : ""}`);
  for (const a of (ctx.appointments ?? []).filter((x) => x.prospectId === p.id)) lines.push(`${lang === "en" ? "Appointment" : "Cita"}: ${dayLabel(a.dayOffset, ctx.todayDow, lang)} ${a.time} · ${(L.kind[a.kind] ?? a.kind)}${a.confirmed ? " ✓" : ""}`);
  for (const f of (ctx.followups ?? []).filter((x) => x.prospectId === p.id && !x.done)) lines.push(`${lang === "en" ? "Pending" : "Pendiente"}: ${f.task}`);
  return lines;
}

export const COMMAND_EXAMPLES = { es: TX.es.examples, en: TX.en.examples };

// ---------- Voz ----------
/** ¿La persona dijo que sí, que no, o que quiere terminar? */
export function parseReply(text) {
  const t = norm(text);
  if (!t) return null;
  if (/^(adios|bye|eso es todo|ya termine|terminar|termina|para|parar|detente|stop|gracias axira|nada mas|cierra|cerrar|that s all|goodbye)( axira)?( gracias)?$/.test(t)) return "end";
  if (/^(no|nah|no gracias|cancela|cancelalo|mejor no|todavia no|espera|no lo hagas|negativo|cancel|don t|nope)\b/.test(t)) return "no";
  if (/^(si|sii|claro|dale|hazlo|haslo|adelante|confirmo|confirmado|correcto|ok|okay|okey|perfecto|de acuerdo|va|esta bien|si hazlo|si dale|si por favor|aprobado|apruebo|envialo|mandalo|yes|yeah|sure|go ahead|do it)\b/.test(t)) return "yes";
  return null;
}

/** Texto listo para leerlo en voz alta: sin símbolos, horas habladas. */
export function speakable(text, lang = "es") {
  return String(text ?? "")
    .replace(/\s*\(demo\)/gi, "")
    .replace(/[«»“”"]/g, "")
    .replace(/[✓✗⚠•→·]/g, ", ")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/(\d{1,2}):00\s*(AM|PM)/g, "$1 $2")
    .replace(/\bAM\b/g, lang === "en" ? "a m" : "de la mañana")
    .replace(/\bPM\b/g, lang === "en" ? "p m" : "de la tarde")
    .replace(/\s+/g, " ").replace(/\s*,[\s,]*/g, ", ").replace(/^[,\s]+|[,\s]+$/g, "").trim();
}
