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
