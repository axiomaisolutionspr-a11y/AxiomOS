// Alertas de seguridad por SMS (Telnyx). Se mandan solo para incidentes P1 y P2,
// una vez por incidente, prioridad y teléfono (la base lo garantiza con alerts_sent).
// Falla CERRADO: sin SECURITY_ALERTS_ENABLED=true, fuera de producción o sin número, no se envía nada.

export const ALERT_PRIORITIES = new Set(["P1", "P2"]);

const E164 = /^\+1\d{10}$/;

/** Normaliza teléfonos de PR/EE. UU. a +1XXXXXXXXXX. Devuelve null si no es válido. */
export function normalizePhone(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (ten.length !== 10 || /^[01]/.test(ten)) return null;
  const phone = `+1${ten}`;
  return E164.test(phone) ? phone : null;
}

/** ¿Se pueden mandar SMS reales ahora? Devuelve { ok, reason }. */
export function alertsReady(env = process.env) {
  if (env.SECURITY_ALERTS_ENABLED !== "true") return { ok: false, reason: "SECURITY_ALERTS_ENABLED no está activo" };
  if (env.VERCEL_ENV && env.VERCEL_ENV !== "production") return { ok: false, reason: "Preview: nunca envía mensajes reales" };
  if (!env.TELNYX_API_KEY) return { ok: false, reason: "Falta TELNYX_API_KEY" };
  if (!normalizePhone(env.SECURITY_TELNYX_FROM)) return { ok: false, reason: "Falta SECURITY_TELNYX_FROM (el número de Telnyx de seguridad)" };
  return { ok: true, reason: "" };
}

/** ¿Este cambio del incidente merece alerta? Solo al abrirse o al subir a P1/P2. */
export function shouldAlert(action, incident) {
  return Boolean(incident) && (action === "created" || action === "escalated") && ALERT_PRIORITIES.has(incident.priority);
}

const plain = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim();

/** Texto corto (un segmento si es posible), sin acentos ni nombres de equipos. */
export function alertText(incident, siteName, { tz = "America/Puerto_Rico" } = {}) {
  const hora = new Date(incident.openedAt).toLocaleTimeString("es-PR", { timeZone: tz, hour: "numeric", minute: "2-digit" });
  const text = `AxiomAI Security: ${incident.priority} ${plain(incident.title)} en ${plain(incident.zoneName)} (${plain(siteName)}) ${hora}. Nuestro equipo lo esta atendiendo.`;
  return text.length > 300 ? text.slice(0, 297) + "..." : text;
}

/** Envía un SMS por la API de Telnyx. `fetchImpl` se puede reemplazar en las pruebas. */
export async function sendTelnyxSms({ to, text, env = process.env, fetchImpl = fetch, timeoutMs = 8000 }) {
  const ready = alertsReady(env);
  if (!ready.ok) return { sent: false, reason: ready.reason };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl("https://api.telnyx.com/v2/messages", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.TELNYX_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: normalizePhone(env.SECURITY_TELNYX_FROM), to, text, ...(env.SECURITY_TELNYX_MESSAGING_PROFILE_ID ? { messaging_profile_id: env.SECURITY_TELNYX_MESSAGING_PROFILE_ID } : {}) }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { sent: false, reason: `Telnyx respondió ${res.status}`, detail: data?.errors?.[0]?.code ?? null };
    return { sent: true, id: data?.data?.id ?? null };
  } catch (e) {
    return { sent: false, reason: e?.name === "AbortError" ? "Telnyx no respondió a tiempo" : "No se pudo conectar con Telnyx" };
  } finally {
    clearTimeout(timer);
  }
}
