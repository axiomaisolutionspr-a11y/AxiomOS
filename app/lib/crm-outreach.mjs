// Contactar al cliente desde el NÚMERO DE LA EMPRESA (no desde el teléfono personal).
// Funciones puras para poder probarlas sin red ni base de datos.

export const WHATSAPP_WINDOW_HOURS = 24;
export const MAX_MESSAGE_LENGTH = 1000;

/** +1XXXXXXXXXX a partir de lo que esté guardado; null si no es un número válido. */
export function toE164(value) {
  const clean = String(value ?? "").trim();
  if (/^\+\d{8,15}$/.test(clean)) return clean;
  const digits = clean.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

/** Texto listo para enviar, o el motivo por el que no se puede. */
export function validateMessage(text) {
  const value = String(text ?? "").replace(/\r\n/g, "\n").trim();
  if (!value) return { ok: false, error: "Escribe el mensaje antes de enviarlo." };
  if (value.length > MAX_MESSAGE_LENGTH) return { ok: false, error: `El mensaje es muy largo (máximo ${MAX_MESSAGE_LENGTH} caracteres).` };
  return { ok: true, value };
}

/**
 * WhatsApp solo permite mensajes libres dentro de 24 horas desde el último mensaje del cliente.
 * Devuelve si la ventana está abierta y cuántas horas le quedan.
 */
export function whatsappWindow(lastUserAt, now = new Date()) {
  if (!lastUserAt) return { open: false, reason: "sin_mensajes" };
  const elapsedH = (now.getTime() - new Date(lastUserAt).getTime()) / 3_600_000;
  if (!(elapsedH >= 0) || elapsedH >= WHATSAPP_WINDOW_HOURS) return { open: false, reason: "ventana_cerrada" };
  return { open: true, hoursLeft: Math.floor(WHATSAPP_WINDOW_HOURS - elapsedH) };
}

export function windowErrorMessage(reason) {
  return reason === "sin_mensajes"
    ? "Este cliente nunca le ha escrito al WhatsApp de la empresa. WhatsApp solo deja escribirle primero con una plantilla aprobada por Meta."
    : "Pasaron más de 24 horas desde el último mensaje del cliente. WhatsApp solo deja escribirle con una plantilla aprobada por Meta, o cuando el cliente vuelva a escribir.";
}

/**
 * TeXML del puente: cuando el dueño contesta, Telnyx marca al cliente mostrando el número de la empresa.
 * Solo acepta números E.164, así que no hay forma de inyectar XML.
 */
export function bridgeTexml(clientE164, businessE164, timeoutSeconds = 30) {
  if (!/^\+\d{8,15}$/.test(clientE164 || "") || !/^\+\d{8,15}$/.test(businessE164 || "")) {
    throw new Error("Número inválido para el puente");
  }
  const t = Math.max(10, Math.min(60, Math.round(timeoutSeconds)));
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Dial callerId="${businessE164}" timeout="${t}"><Number>${clientE164}</Number></Dial></Response>`;
}

// --- Plantilla de seguimiento (para escribir después de las 24 horas) ---
// Categoría UTILITY: solo da seguimiento a una consulta que el cliente ya hizo, sin promoción.
// En EE.UU. y PR (+1) Meta no entrega plantillas de MARKETING, por eso no lleva ofertas ni precios.
export const FOLLOWUP_TEMPLATE = {
  name: "seguimiento_consulta_axiomai",
  language: "es",
  category: "UTILITY",
  body: "Hola {{1}}, le escribimos de AxiomAI Solutions para darle seguimiento a la consulta que nos hizo. ¿Desea que le ayudemos a continuar? Puede responder a este mensaje.",
  example: ["Javier"],
};

/** El texto tal como lo recibe el cliente (para guardarlo en la conversación). */
export function renderFollowupTemplate(name) {
  return FOLLOWUP_TEMPLATE.body.replace("{{1}}", templateName(name));
}

/** Nombre para saludar: si el contacto no tiene nombre propio, el de su perfil de WhatsApp (guardado en las notas). */
export function contactDisplayName(name, notes) {
  const n = String(name ?? "").trim();
  if (n && !/^(contacto|cliente|prospecto)\b/i.test(n)) return n;
  return String(notes ?? "").match(/Nombre de perfil\s*\(sin verificar\):\s*([^\n\r]+)/i)?.[1]?.trim() || "";
}

/** Primer nombre limpio para la plantilla; Meta no acepta saltos de línea ni variables vacías. */
export function templateName(value) {
  const first = String(value ?? "")
    .replace(/\(sin verificar\)/gi, "")
    .replace(/[\r\n\t{}]/g, " ")
    .trim()
    .split(/\s+/)[0] ?? "";
  const clean = first.replace(/[^\p{L}'’-]/gu, "");
  return clean.length >= 2 && clean.length <= 30 ? clean : "cliente";
}

/** Traduce el estado de Meta a algo que el dueño entienda. */
export function templateStatusLabel(status) {
  switch (String(status || "").toUpperCase()) {
    case "APPROVED": return "Aprobada";
    case "PENDING": case "IN_APPEAL": return "En revisión de Meta";
    case "REJECTED": return "Rechazada por Meta";
    case "PAUSED": return "Pausada por Meta";
    case "DISABLED": return "Desactivada por Meta";
    default: return "No creada";
  }
}

// --- Plantilla de confirmación de cita (para después de las 24 horas) ---
// UTILITY: confirma una cita que el cliente ya acordó; sin ofertas ni precios.
export const APPOINTMENT_TEMPLATE = {
  name: "confirmacion_cita_axiomai",
  language: "es",
  category: "UTILITY",
  body: "Hola {{1}}, le confirmamos su cita con AxiomAI Solutions. Fecha: {{2}}. Hora: {{3}} (hora de Puerto Rico). Lugar: {{4}}. Si necesita cambiarla, puede responder a este mensaje.",
  example: ["José", "miércoles 16 de diciembre", "1:00 p. m.", "su oficina en Puerto Nuevo"],
};

/** Datos de la cita limpios para Meta (sin saltos de línea, sin llaves, largo razonable) o el motivo del error. */
export function appointmentParams(fecha, hora, lugar) {
  const clean = (v) => String(v ?? "").replace(/[\r\n\t{}]/g, " ").replace(/\s{2,}/g, " ").trim();
  const f = clean(fecha), h = clean(hora), l = clean(lugar);
  if (!f || !h || !l) return { ok: false, error: "Escribe la fecha, la hora y el lugar de la cita." };
  if (f.length > 60 || h.length > 20 || l.length > 100) return { ok: false, error: "La fecha, la hora o el lugar son muy largos." };
  return { ok: true, values: [f, h, l] };
}

/** El texto tal como lo recibe el cliente. */
export function renderAppointmentTemplate(name, fecha, hora, lugar) {
  return APPOINTMENT_TEMPLATE.body.replace("{{1}}", templateName(name)).replace("{{2}}", fecha).replace("{{3}}", hora).replace("{{4}}", lugar);
}

/** Fecha y hora de Puerto Rico para prellenar la confirmación: { fecha: "miércoles 16 de diciembre", hora: "1:00 p. m." }. */
export function appointmentLabels(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { fecha: "", hora: "" };
  const tz = { timeZone: "America/Puerto_Rico" };
  const fecha = new Intl.DateTimeFormat("es-PR", { ...tz, weekday: "long", day: "numeric", month: "long" }).format(d).replace(",", "");
  const parts = new Intl.DateTimeFormat("en-US", { ...tz, hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value ?? "";
  return { fecha, hora: `${get("hour")}:${get("minute")} ${get("dayPeriod").toUpperCase() === "AM" ? "a. m." : "p. m."}` };
}
