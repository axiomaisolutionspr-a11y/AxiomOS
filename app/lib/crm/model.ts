export const STAGES = ["Nuevo", "Seguimiento", "Contactado", "Interesado", "Cita agendada", "Cotización enviada", "Negociación", "Vendido", "Perdido"] as const;
export type Stage = typeof STAGES[number];
export type Channel = "WhatsApp" | "Llamada" | "Web";
export type Message = { id: string; text: string; at: string; channel: Channel; incoming: boolean };
export type Contact = {
  id: string; name: string; company: string; phone: string; stage: Stage;
  assignee: string; followUpAt: string | null; lastSeenAt: string;
  notes: string; request: string; nextAction: string; unread: number;
  channel: Channel; messages: Message[];
  /** El dueño lo marcó para no darle seguimiento (prueba, error, spam…): no sale como atrasado. */
  doNotFollow?: string | null;
};
export type Sector = "optica" | "dealer";
export function phoneKey(value: string) { return value.replace(/\D/g, "").slice(-10); }
export function isClosed(contact: Contact) { return contact.stage === "Vendido" || contact.stage === "Perdido"; }
/** No se le da seguimiento: caso cerrado o marcado por el dueño (prueba, error, spam…). */
export function noFollowUp(contact: Pick<Contact, "stage"> & { doNotFollow?: string | null }) { return contact.stage === "Vendido" || contact.stage === "Perdido" || Boolean(contact.doNotFollow); }
export function isOverdue(contact: Contact, now = Date.now()) { return !noFollowUp(contact) && Boolean(contact.followUpAt) && new Date(contact.followUpAt!).getTime() <= now; }
export function needsAttention(contact: Contact, now = Date.now()) {
  return contact.unread > 0 || isOverdue(contact, now);
}
export function nextAction(contact: Pick<Contact, "stage" | "unread" | "followUpAt"> & { doNotFollow?: string | null }) {
  if (contact.doNotFollow && contact.unread === 0) return `No darle seguimiento (${contact.doNotFollow.toLowerCase()}).`;
  if (contact.unread > 0) return "Revisar la conversación y decidir cómo responder.";
  if (contact.stage === "Cita agendada") return "Confirmar la cita y revisar los preparativos.";
  if (contact.stage === "Cotización enviada") return "Dar seguimiento a la cotización.";
  if (contact.stage === "Vendido") return "Revisar si necesita atención después de la venta.";
  if (contact.stage === "Perdido") return "Caso cerrado. Conservar el historial.";
  if (contact.followUpAt) return "Contactar al cliente en la fecha programada.";
  return "Contactar al cliente y acordar el próximo paso.";
}
export function summaryFromNotes(notes: string) {
  const match = [...notes.matchAll(/(?:Solicitud|Solicitud del cliente|Motivo):\s*([^\n]+)/g)].at(-1);
  if (match?.[1]) return match[1].slice(0, 220);
  const team = [...notes.matchAll(/Nota del equipo:\s*([^\n]+)/g)].at(-1);
  if (team?.[1]) return team[1].slice(0, 220);
  return "Todavía no sabemos qué necesita. Escríbele o llámalo para preguntarle.";
}
export function cleanNotes(notes: string) {
  return notes.replace(/^.*\[WA_(?:REQUEST|EMAIL_ACCEPTED|SMS_ATTEMPT|SMS_ACCEPTED):[^\]]+\].*\n?/gm, "").trim();
}
export function dateLabel(value: string | null) {
  if (!value) return "Sin programar";
  return new Intl.DateTimeFormat("es-PR", { day:"numeric", month:"short", hour:"numeric", minute:"2-digit", timeZone:"America/Puerto_Rico" }).format(new Date(value));
}
export function inputDate(value: string | null) {
  if (!value) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone:"America/Puerto_Rico", year:"numeric", month:"2-digit", day:"2-digit", hour:"2-digit", minute:"2-digit", hourCycle:"h23" }).formatToParts(new Date(value));
  const part = (type:string) => parts.find(p => p.type === type)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}
