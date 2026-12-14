// Seguimiento automático de Axira por WhatsApp.
//
// Regla: si Axira fue la última en hablar y el cliente no contesta en unas horas,
// Axira le escribe UNA vez para retomar la conversación. Nunca insiste.
//
// Seguridad:
// - Apagado por defecto: solo corre si el dueño enciende "Seguimiento" en el CRM.
// - Solo dentro de la ventana de 24 horas de WhatsApp (mensaje de servicio, sin plantilla).
// - Solo en horario de 8:00 a.m. a 8:00 p.m. de Puerto Rico.
// - Se salta clientes que pidieron no recibir mensajes, prospectos "Perdido"
//   bajas manuales de WhatsApp y clientes con una llamada o contacto ya pautado por el equipo.
// - Un seguimiento como máximo por cada mensaje del cliente (llave única en la base).

export const FOLLOW_UP_CHANNEL = "whatsapp";
export const DEFAULT_DELAY_HOURS = 4;
export const WINDOW_HOURS = 23; // margen de 1 hora antes de que cierre la ventana de 24 h
export const MAX_PER_RUN = 10;

export const FOLLOW_UP_MESSAGE =
  "¡Hola! Te escribo para darle seguimiento a nuestra conversación. " +
  "¿Te quedó alguna duda o quieres que te ayude con el próximo paso? " +
  "Aquí estoy para ayudarte. — Axira, AxiomAI Solutions";

function plain(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

const OPT_OUT_PATTERNS = [
  /\bno me (escribas|escriban|contactes|contacten|llames|llamen|molestes|molesten)\b/,
  /\b(no|ya no) (me )?interes[a]?\b/,
  /\bno (estoy|estamos) interesad[oa]s?\b/,
  /\bno interesad[oa]s?\b/,
  /\b(scam|estafa|fraude|spam)\b/,
  /\bno (compro|necesito|quiero) nada\b/,
  /\bno (he|hemos) (conversado|conversation|hablado|escrito)\b/,
  /\bno gracias\b/,
  /\b(dar|darme|darse) de baja\b/,
  /^(baja|stop|parar|cancelar|unsubscribe|alto)[.!]*$/,
  /\bno (quiero|deseo) (recibir|mas|más)\b/,
  /\bdejen de (escribir|enviar|mandar)\b/,
];

/** ¿El mensaje del cliente pide que no le escriban, dice que no le interesa o nos acusa de estafa? */
export function isOptOutText(text) {
  const t = plain(text);
  if (!t) return false;
  return OPT_OUT_PATTERNS.some((re) => re.test(t));
}

function isResetCommand(text) {
  const t = plain(text);
  return t === "#nueva_conversacion" || t === "#nueva-conversacion" || t === "#reset";
}

/** Hora de Puerto Rico (0-23). PR no cambia de horario. */
export function puertoRicoHour(now = new Date()) {
  return Number(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Puerto_Rico", hour: "numeric", hourCycle: "h23" }).format(now)
  );
}

export function isBusinessHour(now = new Date()) {
  const h = puertoRicoHour(now);
  return h >= 8 && h < 20;
}

/** Destinatario a partir de la identidad guardada ("7875551234" o "bsuid:…"). */
export function recipientFromIdentity(identity) {
  const value = String(identity ?? "").trim();
  if (!value) return null;
  if (value.startsWith("bsuid:")) {
    const id = value.slice(6).trim();
    return id ? { kind: "bsuid", value: id } : null;
  }
  const digits = value.replace(/\D/g, "");
  return digits.length >= 10 ? { kind: "phone", value: digits } : null;
}

/** ¿El seguimiento está encendido? Falla CERRADO: sin ajuste o sin base, no envía. */
export async function axiraFollowUpEnabled(sql, channel = FOLLOW_UP_CHANNEL) {
  if (!sql) return false;
  try {
    const rows = await sql`SELECT (to_jsonb(s)->>'follow_up') AS follow_up FROM axira_channel_settings s WHERE channel = ${channel} LIMIT 1`;
    return rows[0]?.follow_up === "true";
  } catch {
    return false;
  }
}

/**
 * Decide, para una conversación ya filtrada por tiempos en SQL, si se envía o por qué no.
 * `ctx` trae datos del CRM: etapa del prospecto y si tiene baja manual.
 */
export function followUpDecision(conv, ctx = {}) {
  if (conv?.last_user_text == null) return { send: false, reason: "sin_mensaje_cliente" };
  if (isResetCommand(conv.last_user_text)) return { send: false, reason: "reinicio" };
  if (isOptOutText(conv.last_user_text)) return { send: false, reason: "cliente_no_quiere" };
  // Basta con que lo haya dicho en cualquier mensaje reciente, aunque después escriba "gracias".
  if (Array.isArray(conv.user_texts) && conv.user_texts.some(isOptOutText)) return { send: false, reason: "cliente_no_quiere" };
  if (ctx.stage === "Perdido") return { send: false, reason: "prospecto_perdido" };
  if (ctx.optedOut) return { send: false, reason: "baja_manual" };
  // El equipo ya tiene pautado contactarlo (llamada o recordatorio cercano): no se manda el seguimiento genérico.
  if (ctx.scheduledContact) return { send: false, reason: "contacto_pautado" };
  if (!recipientFromIdentity(conv.identity)) return { send: false, reason: "sin_destinatario" };
  return { send: true, reason: "listo" };
}

/**
 * ¿El equipo pautó contactar al cliente (llamada o recordatorio) para DESPUÉS de su último mensaje,
 * y esa fecha es futura o de las últimas 24 h? El aviso genérico "revisar ahora" (fecha ≈ su mensaje) no cuenta.
 */
export function hasScheduledContact(followUpAt, lastUserAt, now = new Date()) {
  if (!followUpAt) return false;
  const t = new Date(followUpAt).getTime();
  if (Number.isNaN(t) || t < now.getTime() - 24 * 3600_000) return false;
  const u = lastUserAt ? new Date(lastUserAt).getTime() : NaN;
  return Number.isNaN(u) ? t > now.getTime() : t > u + 3600_000;
}

/** Conversaciones donde Axira habló última, el cliente calló y la ventana sigue abierta. */
export async function findCandidates(sql, { delayHours = DEFAULT_DELAY_HOURS, limit = MAX_PER_RUN * 2 } = {}) {
  return sql`
    WITH conv AS (
      SELECT
        conversation_key,
        MAX(created_at) FILTER (WHERE role = 'user') AS last_user_at,
        MAX(created_at) FILTER (WHERE role = 'assistant') AS last_axira_at,
        (ARRAY_AGG(message ORDER BY created_at DESC, id DESC) FILTER (WHERE role = 'user'))[1] AS last_user_text,
        ARRAY_AGG(message ORDER BY created_at DESC, id DESC) FILTER (WHERE role = 'user') AS user_texts,
        (ARRAY_AGG(phone ORDER BY created_at DESC, id DESC))[1] AS identity
      FROM whatsapp_messages
      WHERE created_at > NOW() - INTERVAL '30 hours'
      GROUP BY conversation_key
    )
    SELECT conversation_key, last_user_at, last_axira_at, last_user_text, user_texts, identity
    FROM conv
    WHERE last_user_at IS NOT NULL
      AND last_axira_at > last_user_at
      AND last_axira_at < NOW() - MAKE_INTERVAL(hours => ${delayHours})
      AND last_user_at > NOW() - MAKE_INTERVAL(hours => ${WINDOW_HOURS})
      AND NOT EXISTS (
        SELECT 1 FROM axira_followups f
        WHERE f.channel = ${FOLLOW_UP_CHANNEL}
          AND f.conversation_key = conv.conversation_key
          AND f.after_user_at = conv.last_user_at
      )
    ORDER BY last_axira_at ASC
    LIMIT ${limit}
  `;
}

async function crmContext(sql, identity, lastUserAt = null) {
  const recipient = recipientFromIdentity(identity);
  if (recipient?.kind !== "phone") return {};
  const key = recipient.value.slice(-10);
  let stage = null;
  let optedOut = false;
  let scheduledContact = false;
  try {
    const rows = await sql`SELECT crm_stage, follow_up_at FROM prospects WHERE prospect_key = ${`phone:${key}`} LIMIT 1`;
    stage = rows[0]?.crm_stage ?? null;
    scheduledContact = hasScheduledContact(rows[0]?.follow_up_at, lastUserAt);
  } catch { /* sin CRM: no bloquea por etapa */ }
  try {
    const rows = await sql`SELECT 1 FROM axiomos_commercial.whatsapp_manual_opt_outs WHERE phone_key = ${key} LIMIT 1`;
    optedOut = rows.length > 0;
  } catch { /* sin tabla de bajas */ }
  return { stage, optedOut, scheduledContact };
}

/**
 * Corre una ronda de seguimientos.
 * `send(recipient, text)` envía por WhatsApp. Con `dryRun` solo informa, no envía ni guarda.
 */
export async function runFollowUps({ sql, send, now = new Date(), dryRun = false, delayHours = DEFAULT_DELAY_HOURS }) {
  const result = { enabled: false, businessHour: isBusinessHour(now), dryRun, checked: 0, sent: 0, failed: 0, skipped: [] };
  result.enabled = await axiraFollowUpEnabled(sql);
  if (!dryRun && (!result.enabled || !result.businessHour)) return result;

  const candidates = await findCandidates(sql, { delayHours });
  for (const conv of candidates) {
    if (result.sent + result.failed >= MAX_PER_RUN) break;
    result.checked++;
    const decision = followUpDecision(conv, await crmContext(sql, conv.identity, conv.last_user_at));
    if (!decision.send) {
      result.skipped.push(decision.reason);
      continue;
    }
    if (dryRun) {
      result.skipped.push("simulacion");
      continue;
    }
    // Reservar primero: si otra ronda ya lo tomó, no se envía dos veces.
    const claimed = await sql`
      INSERT INTO axira_followups (channel, conversation_key, recipient, after_user_at, status, message)
      VALUES (${FOLLOW_UP_CHANNEL}, ${conv.conversation_key}, ${String(conv.identity)}, ${conv.last_user_at}, 'sending', ${FOLLOW_UP_MESSAGE})
      ON CONFLICT (channel, conversation_key, after_user_at) DO NOTHING
      RETURNING id
    `;
    if (!claimed.length) {
      result.skipped.push("ya_reservado");
      continue;
    }
    try {
      await send(recipientFromIdentity(conv.identity), FOLLOW_UP_MESSAGE);
      await sql`UPDATE axira_followups SET status = 'sent', updated_at = NOW() WHERE id = ${claimed[0].id}`;
      await sql`
        INSERT INTO whatsapp_messages (conversation_key, phone, role, message)
        VALUES (${conv.conversation_key}, ${String(conv.identity)}, 'assistant', ${FOLLOW_UP_MESSAGE})
      `;
      result.sent++;
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 500) : "error";
      await sql`UPDATE axira_followups SET status = 'failed', error = ${message}, updated_at = NOW() WHERE id = ${claimed[0].id}`;
      result.failed++;
    }
  }
  return result;
}

/** Resumen para el panel: cuántos seguimientos se enviaron en las últimas 24 h. */
export async function followUpSummary(sql) {
  try {
    const rows = await sql`
      SELECT COUNT(*) FILTER (WHERE status = 'sent')::int AS sent,
             COUNT(*) FILTER (WHERE status = 'failed')::int AS failed
      FROM axira_followups WHERE created_at > NOW() - INTERVAL '24 hours'
    `;
    return { ready: true, sent: rows[0]?.sent ?? 0, failed: rows[0]?.failed ?? 0 };
  } catch {
    return { ready: false, sent: 0, failed: 0 };
  }
}
