// Mensaje en espera (WhatsApp, más de 24 h): reglas puras, sin red ni base de datos.
import { isOptOutText } from "./axira-followups.mjs";

export const PENDING_MAX_DAYS = 14;

/** ¿Se puede enviar ahora el mensaje en espera, cuando el cliente acaba de escribir `incoming`? */
export function pendingDecision(pending, incoming, now = new Date()) {
  if (!pending || pending.sent_at || pending.canceled_at) return { send: false, reason: "no_hay" };
  if (isOptOutText(incoming)) return { send: false, cancel: true, reason: "baja" };
  const age = now.getTime() - new Date(pending.created_at).getTime();
  if (!(age >= 0) || age > PENDING_MAX_DAYS * 86400_000) return { send: false, cancel: true, reason: "vencido" };
  return { send: true };
}
