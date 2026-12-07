// Conversación de Axira Asiste que sobrevive a cerrar el panel o cambiar de cliente (solo en esta pestaña).
// Se guarda en sessionStorage del navegador: no va a la base ni a ningún servicio.

export const MAX_TURNS = 30;
const PREFIX = "axira-asiste-chat:";

/** Clave de la conversación: una por cliente (y por tarea), una general para el negocio. */
export function chatKey(target) {
  if (!target) return "";
  if (target.scope === "cliente") return `c:${target.contact?.id ?? ""}`;
  return "g";
}

export function loadChat(storage, key) {
  if (!storage || !key) return [];
  try {
    const data = JSON.parse(storage.getItem(PREFIX + key) || "[]");
    return Array.isArray(data) ? data.filter(t => t && typeof t.question === "string" && t.advice && typeof t.advice === "object").slice(-MAX_TURNS) : [];
  } catch { return []; }
}

export function saveChat(storage, key, turns) {
  if (!storage || !key) return;
  try { storage.setItem(PREFIX + key, JSON.stringify((turns || []).slice(-MAX_TURNS))); } catch { /* lleno o bloqueado: se sigue sin guardar */ }
}

export function clearChat(storage, key) {
  if (!storage || !key) return;
  try { storage.removeItem(PREFIX + key); } catch { /* nada */ }
}

/** Respuesta de ejemplo para el demo (no consulta la IA ni la base). */
export function demoAdvice(question, contactName) {
  const who = contactName ? ` sobre ${contactName}` : "";
  return {
    resumen: `Respuesta de ejemplo${who}: en el CRM real Axira analiza la conversación y contesta «${String(question).slice(0, 120)}».`,
    hechos: [], interpretaciones: [],
    recomendaciones: [{ accion: "Sigue trabajando en el CRM", motivo: "El panel queda abierto al lado; puedes consultar mientras atiendes otros clientes." }],
    borradores: [], prioridad: "baja", no_verificable: [], alertas: [], revision: null,
  };
}
