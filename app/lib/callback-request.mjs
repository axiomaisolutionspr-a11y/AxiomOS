// Cuando un cliente pide que LO LLAMEMOS: Axira confirma que lo llamamos nosotros (nunca le pide que llame él),
// entiende el día y la hora ("mañana", "el lunes", "2pm", "a las 2:30") y el CRM queda con el recordatorio.
// Funciones puras; la hora es de Puerto Rico (UTC-4, sin horario de verano).

const PR_OFFSET_HOURS = -4;
const DAYS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const DAY_LABEL = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const plain = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

const ASKS_CALL = /\b(llamame|llamenme|llameme|me llamas|me llaman|me llamen|me llame|me puedes llamar|me pueden llamar|me podrias llamar|me podrian llamar|puedes llamarme|pueden llamarme|podrias llamarme|podrian llamarme|llamarme|que me llamen|me das una llamada|me dan una llamada|me hacen una llamada|call me)\b/;
const REFUSES = /\b(no me llam\w*|no quiero que me llam\w*|no necesito llamada|no me interesa)\b/;
// Pregunta de Axira o del equipo sobre la hora de la llamada.
const ASKED_TIME = /(a que hora|que dia|que horario|cuando).{0,80}\b(llamemos|llame|llamar|llamada)\b|\b(llamemos|llamarle|llamarte)\b.{0,40}\?/;

/** Partes de la fecha en hora de Puerto Rico. */
function prParts(date) {
  const local = new Date(date.getTime() + PR_OFFSET_HOURS * 3600_000);
  return { y: local.getUTCFullYear(), m: local.getUTCMonth(), d: local.getUTCDate(), dow: local.getUTCDay(), h: local.getUTCHours() };
}
function prDate(y, m, d, h = 0, min = 0) {
  return new Date(Date.UTC(y, m, d, h - PR_OFFSET_HOURS, min));
}

/** "mañana", "hoy", "pasado mañana" o un día de la semana → { y, m, d } en Puerto Rico. */
export function parseDay(text, now = new Date()) {
  const t = plain(text);
  const base = prParts(now);
  const shift = (n) => { const x = prDate(base.y, base.m, base.d + n, 12); const p = prParts(x); return { y: p.y, m: p.m, d: p.d }; };
  if (/\bpasado manana\b/.test(t)) return shift(2);
  // "mañana" como día; "en/por/de la mañana" es la hora.
  if (/\bmanana\b/.test(t.replace(/\b(en|por|de) la manana\b/g, ""))) return shift(1);
  if (/\bhoy\b/.test(t)) return shift(0);
  const i = DAYS.findIndex((day) => new RegExp(`\\b${day}\\b`).test(t));
  if (i >= 0) { let n = (i - base.dow + 7) % 7; if (n === 0) n = 7; return shift(n); }
  return null;
}

/** "2pm", "2:30 p. m.", "a las 2", "14:00", "en la tarde" → { h, min } o { period }. */
export function parseTime(text) {
  const t = plain(text).replace(/\bp\.? ?m\.?/g, "pm").replace(/\ba\.? ?m\.?/g, "am");
  let m = t.match(/\b(\d{1,2})(?::(\d{2}))? ?(am|pm)\b/);
  if (m) {
    let h = Number(m[1]) % 12; if (m[3] === "pm") h += 12;
    const min = Number(m[2] ?? 0);
    return h <= 23 && min < 60 ? { h, min } : null;
  }
  m = t.match(/\b(\d{1,2}):(\d{2})\b/);
  if (m && Number(m[1]) <= 23 && Number(m[2]) < 60) {
    let h = Number(m[1]);
    if (h >= 1 && h <= 6) h += 12; // "3:00" en horario de trabajo es de la tarde
    return { h, min: Number(m[2]) };
  }
  m = t.match(/\ba la(?:s)? (\d{1,2})\b(?: (de la (manana|tarde|noche)))?/);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) {
    let h = Number(m[1]);
    if (m[3] === "tarde" || m[3] === "noche" || (!m[3] && h >= 1 && h <= 6)) h = h % 12 + 12;
    return { h, min: 0 };
  }
  if (/\b(en|por) la tarde\b|\bde tarde\b/.test(t)) return { period: "tarde" };
  if (/\b(en|por) la manana\b|\btemprano\b/.test(t)) return { period: "mañana" };
  if (/\b(en|por) la noche\b/.test(t)) return { period: "noche" };
  return null;
}

function hourLabel(h, min) {
  const suffix = h >= 12 ? "p. m." : "a. m.";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(min).padStart(2, "0")} ${suffix}`;
}
function dayLabel(day, now) {
  const base = prParts(now);
  const date = prDate(day.y, day.m, day.d, 12);
  const dow = prParts(date).dow;
  const rel = day.y === base.y && day.m === base.m && day.d === base.d ? "hoy, "
    : prParts(prDate(base.y, base.m, base.d + 1, 12)).d === day.d ? "mañana, " : "el ";
  return `${rel}${DAY_LABEL[dow]} ${day.d} de ${MONTHS[day.m]}`;
}

/**
 * ¿El cliente pidió que lo llamemos (ahora o contestando a qué hora)? Devuelve null si no.
 * history: [{ role: "user" | "assistant", text }], con el mensaje actual al final o sin él.
 */
export function detectCallbackRequest(text, history = [], now = new Date()) {
  const t = plain(text);
  if (REFUSES.test(t)) return null;
  const previousAssistant = plain([...history].reverse().find((h) => h.role === "assistant")?.text ?? "");
  const asksNow = ASKS_CALL.test(t);
  const answersTime = !asksNow && ASKED_TIME.test(previousAssistant) && Boolean(parseTime(t) || parseDay(t, now));
  if (!asksNow && !answersTime) return null;
  // El día puede venir de mensajes anteriores del cliente ("si me llamas mañana" … "2pm").
  const recentUser = history.filter((h) => h.role === "user").slice(-4).map((h) => h.text);
  let day = parseDay(t, now);
  if (!day) for (const earlier of [...recentUser].reverse()) { day = parseDay(earlier, now); if (day) break; }
  const time = parseTime(t);
  let when = null;
  if (day && time && Number.isInteger(time.h)) when = prDate(day.y, day.m, day.d, time.h, time.min);
  else if (day) when = prDate(day.y, day.m, day.d, time?.period === "tarde" ? 14 : time?.period === "noche" ? 18 : 9, 0);
  const label = [day ? dayLabel(day, now) : null,
    time && Number.isInteger(time.h) ? `a las ${hourLabel(time.h, time.min)}` : time?.period ? `en la ${time.period}` : null].filter(Boolean).join(" ");
  return { day, time, when, label, exact: Boolean(day && time && Number.isInteger(time.h)) };
}

/** Respuesta de Axira: confirma que NOSOTROS llamamos. Solo pregunta lo que falta. */
export function callbackReply(request, name = "") {
  const who = /^[A-Za-zÁÉÍÓÚÑáéíóúñü]{2,20}$/.test(String(name).trim()) ? `, ${String(name).trim()}` : "";
  if (request.exact) return `Perfecto${who}. Le llamaremos ${request.label} desde el 787-450-3679. Si necesita cambiar la hora, solo escríbanos por aquí.`;
  if (request.day) return `Claro${who}. ¿A qué hora ${request.label.replace(/^(hoy|mañana), /, "del ").replace(/^el /, "del ")} le conviene que le llamemos?`;
  return `Claro${who}. ¿Qué día y a qué hora le conviene que le llamemos?`;
}

/**
 * Línea de contexto para Axira cuando el equipo ya tiene pautado contactar al cliente
 * (recordatorio del CRM). Da la fecha exacta, dice si es hoy o mañana y evita que Axira
 * repita "mañana" de un mensaje viejo. Devuelve "" si no hay nada pautado cerca.
 */
export function scheduledContactLine(followUpAt, now = new Date()) {
  const when = followUpAt ? new Date(followUpAt) : null;
  if (!when || Number.isNaN(when.getTime())) return "";
  const diffH = (when.getTime() - now.getTime()) / 3600_000;
  // Solo contactos futuros (el aviso genérico "revisar ahora" no es una llamada pautada).
  if (diffH < 0.25 || diffH > 24 * 14) return "";
  const a = prParts(when);
  const b = prParts(now);
  const dayGap = Math.round((Date.UTC(a.y, a.m, a.d) - Date.UTC(b.y, b.m, b.d)) / 86400_000);
  const local = new Date(when.getTime() + PR_OFFSET_HOURS * 3600_000);
  const h = local.getUTCHours(), min = local.getUTCMinutes();
  const hour = `${h % 12 || 12}:${String(min).padStart(2, "0")} ${h < 12 ? "a. m." : "p. m."}`;
  const rel = dayGap === 0 ? "HOY, " : dayGap === 1 ? "mañana, " : "";
  const date = `${rel}${DAY_LABEL[a.dow]} ${a.d} de ${MONTHS[a.m]} a las ${hour}`;
  return (
    `CONTACTO PAUTADO EN EL CRM: el equipo de AxiomAI Solutions va a llamar o contactar a este cliente ${date} (hora de Puerto Rico). ` +
    `Usa siempre esa fecha exacta: nunca digas "mañana" si es hoy, y no repitas fechas relativas de mensajes viejos. ` +
    `Si el cliente confirma (por ejemplo "en eso quedamos", "ok", "perfecto"), solo confirma la cita en una frase; no pidas disculpas ni preguntes qué quedó mal. ` +
    `Nunca le pidas que llame él.`
  );
}
