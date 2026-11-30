// Interruptor por canal: ¿Axira contesta sola en este canal?
// Regla de seguridad: si el ajuste no existe o la base falla, se comporta como hoy (Axira contesta).
// Así, publicar este código no cambia nada hasta que el dueño apague un canal desde el CRM.

/** Canales que se pueden pausar desde el CRM (el código del canal revisa el interruptor). */
export const SWITCHABLE = ["whatsapp", "messenger", "instagram"];

/** Canales con seguimiento automático disponible. */
export const FOLLOW_UP_CHANNELS = ["whatsapp"];

/** Lista que ve el dueño. `status` explica la situación real de cada conexión. */
export const CHANNELS = [
  { id: "whatsapp", label: "WhatsApp", switchable: true, note: "Axira contesta los mensajes de WhatsApp del 787-450-3679." },
  { id: "llamadas", label: "Llamadas", switchable: false, fixed: "Activa", note: "Axira contesta el 787-500-0289. Se enciende o apaga en Telnyx." },
  { id: "messenger", label: "Messenger", switchable: true, note: "Axira contesta los mensajes de la página de Facebook." },
  { id: "texto", label: "Texto (SMS)", switchable: false, fixed: "Próximamente", note: "Hoy los textos solo se usan para avisos; Axira todavía no contesta SMS." },
  { id: "instagram", label: "Instagram", switchable: true, pending: "Esperando aprobación de Meta", note: "Se activa cuando Meta apruebe la app." },
  { id: "linkedin", label: "LinkedIn", switchable: false, fixed: "Próximamente", note: "Conexión futura." },
];

/** ¿Axira debe contestar sola en este canal? Por defecto sí (comportamiento actual). */
export async function axiraReplyEnabled(sql, channel) {
  if (!sql || !SWITCHABLE.includes(channel)) return true;
  try {
    const rows = await sql`SELECT auto_reply FROM axira_channel_settings WHERE channel = ${channel} LIMIT 1`;
    return rows.length === 0 ? true : rows[0].auto_reply !== false;
  } catch {
    return true; // sin tabla o sin conexión: no cambiar el comportamiento
  }
}

/** Estado de todos los canales para el panel. `ready` = el ajuste ya está activado en la base. */
export async function loadChannelStates(sql) {
  let saved = new Map();
  let ready = false;
  let followUpReady = false;
  if (sql) {
    try {
      // to_jsonb tolera que la columna follow_up todavía no exista.
      const rows = await sql`SELECT channel, auto_reply, (to_jsonb(s)->>'follow_up') AS follow_up, TO_CHAR(updated_at AT TIME ZONE 'America/Puerto_Rico', 'DD/MM HH12:MI AM') AS updated FROM axira_channel_settings s`;
      saved = new Map(rows.map((r) => [r.channel, r]));
      ready = true;
    } catch { ready = false; }
    if (ready) {
      try {
        const t = await sql`SELECT to_regclass('public.axira_followups') IS NOT NULL AS ok`;
        followUpReady = t[0]?.ok === true;
      } catch { followUpReady = false; }
    }
  }
  return CHANNELS.map((c) => ({
    id: c.id, label: c.label, note: c.note, switchable: c.switchable && ready && !c.pending,
    status: c.fixed ?? c.pending ?? (saved.get(c.id)?.auto_reply === false ? "En pausa" : "Activa"),
    on: c.fixed ? c.fixed === "Activa" : c.pending ? false : saved.get(c.id)?.auto_reply !== false,
    updated: saved.get(c.id)?.updated ?? null,
    // Seguimiento automático: por ahora solo WhatsApp. Apagado por defecto.
    followUpSwitchable: FOLLOW_UP_CHANNELS.includes(c.id) && followUpReady,
    followUpOn: FOLLOW_UP_CHANNELS.includes(c.id) && saved.get(c.id)?.follow_up === "true",
    followUp: FOLLOW_UP_CHANNELS.includes(c.id) && followUpReady
      ? (saved.get(c.id)?.follow_up === "true" ? "Activo" : "Apagado")
      : "Próximamente",
  }));
}
