// Agenda de citas del CRM (demos y evaluaciones). Hora de Puerto Rico (UTC-4, sin horario de verano).
// Funciones puras para disponibilidad + acceso a la tabla crm_appointments.

export const AGENDA = {
  tzOffsetHours: -4,             // America/Puerto_Rico
  days: [1, 2, 3, 4, 5],         // lunes a viernes
  openMinutes: 9 * 60,           // 9:00 a. m.
  closeMinutes: 17 * 60,         // 5:00 p. m. (la última cita empieza 4:30)
  slotMinutes: 30,
  minLeadMinutes: 120,           // no agendar con menos de 2 horas de aviso
  maxDaysAhead: 60,
};

export const ACTIVE_STATUSES = ["agendada", "confirmada"];

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** "2026-12-03" + "10:30" (hora de PR) → Date UTC, o null si no es válida. */
export function localToUtc(fecha, hora, cfg = AGENDA) {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(fecha || "").trim());
  const h = /^(\d{1,2}):(\d{2})$/.exec(String(hora || "").trim());
  if (!d || !h) return null;
  const [y, mo, da] = [Number(d[1]), Number(d[2]), Number(d[3])];
  const [hh, mm] = [Number(h[1]), Number(h[2])];
  if (mo < 1 || mo > 12 || da < 1 || da > 31 || hh > 23 || mm > 59) return null;
  if (new Date(Date.UTC(y, mo - 1, da)).getUTCMonth() !== mo - 1) return null; // p. ej. 31 de noviembre
  return new Date(Date.UTC(y, mo - 1, da, hh - cfg.tzOffsetHours, mm));
}

/** Partes locales (PR) de una fecha UTC. */
export function localParts(date, cfg = AGENDA) {
  const l = new Date(date.getTime() + cfg.tzOffsetHours * 3600_000);
  return { y: l.getUTCFullYear(), mo: l.getUTCMonth() + 1, d: l.getUTCDate(), dow: l.getUTCDay(), min: l.getUTCHours() * 60 + l.getUTCMinutes() };
}

const pad = (n) => String(n).padStart(2, "0");
export function localDateString(date, cfg = AGENDA) { const p = localParts(date, cfg); return `${p.y}-${pad(p.mo)}-${pad(p.d)}`; }
export function localTimeString(date, cfg = AGENDA) { const p = localParts(date, cfg); return `${pad(Math.floor(p.min / 60))}:${pad(p.min % 60)}`; }

/** "martes 3 de diciembre, 10:30 a. m." */
export function formatSlot(date, lang = "es", cfg = AGENDA) {
  const p = localParts(date, cfg);
  const h24 = Math.floor(p.min / 60), m = p.min % 60;
  const h12 = ((h24 + 11) % 12) + 1;
  if (lang === "en") {
    const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    return `${days[p.dow]}, ${months[p.mo - 1]} ${p.d}, ${h12}:${pad(m)} ${h24 < 12 ? "AM" : "PM"}`;
  }
  return `${DIAS[p.dow]} ${p.d} de ${MESES[p.mo - 1]}, ${h12}:${pad(m)} ${h24 < 12 ? "a. m." : "p. m."}`;
}

/** Hoy en PR, para que la IA sepa qué fecha es. */
export function todayText(now = new Date(), cfg = AGENDA) {
  const p = localParts(now, cfg);
  return `${DIAS[p.dow]} ${p.d} de ${MESES[p.mo - 1]} de ${p.y} (${p.y}-${pad(p.mo)}-${pad(p.d)}), hora de Puerto Rico ${localTimeString(now, cfg)}`;
}

function withinHours(date, cfg) {
  const p = localParts(date, cfg);
  return cfg.days.includes(p.dow) && p.min >= cfg.openMinutes && p.min + cfg.slotMinutes <= cfg.closeMinutes && p.min % cfg.slotMinutes === 0;
}

function overlaps(date, busy, cfg) {
  const s = date.getTime(), e = s + cfg.slotMinutes * 60_000;
  return busy.some((b) => {
    const bs = new Date(b.starts_at ?? b).getTime();
    const be = b.ends_at ? new Date(b.ends_at).getTime() : bs + cfg.slotMinutes * 60_000;
    return s < be && bs < e;
  });
}

/** Revisa un horario pedido. busy = citas activas [{starts_at, ends_at}]. */
export function checkSlot(date, busy, now = new Date(), cfg = AGENDA) {
  if (!date) return { ok: false, reason: "fecha_invalida" };
  if (date.getTime() < now.getTime() + cfg.minLeadMinutes * 60_000) return { ok: false, reason: "muy_pronto" };
  if (date.getTime() > now.getTime() + cfg.maxDaysAhead * 86_400_000) return { ok: false, reason: "muy_lejos" };
  if (!withinHours(date, cfg)) return { ok: false, reason: "fuera_de_horario" };
  if (overlaps(date, busy, cfg)) return { ok: false, reason: "ocupado" };
  return { ok: true };
}

/** Próximos horarios libres a partir de una fecha (primero el mismo día, cerca de la hora pedida). */
export function freeSlots(from, busy, count = 3, now = new Date(), cfg = AGENDA) {
  const out = [];
  const step = cfg.slotMinutes * 60_000;
  let t = Math.max(from.getTime(), now.getTime() + cfg.minLeadMinutes * 60_000);
  t = Math.ceil(t / step) * step;
  const limit = now.getTime() + cfg.maxDaysAhead * 86_400_000;
  while (out.length < count && t <= limit) {
    const d = new Date(t);
    if (withinHours(d, cfg) && !overlaps(d, busy, cfg)) out.push(d);
    t += step;
  }
  return out;
}

/** Horarios libres de un día (PR). */
export function freeSlotsOnDay(fecha, busy, max = 16, now = new Date(), cfg = AGENDA) {
  const start = localToUtc(fecha, "00:00", cfg);
  if (!start) return [];
  const end = start.getTime() + 86_400_000;
  return freeSlots(start, busy, max, now, cfg).filter((d) => d.getTime() < end);
}

const REASON_ES = {
  fecha_invalida: "la fecha u hora no es válida",
  muy_pronto: "es demasiado pronto (se necesitan al menos 2 horas de aviso)",
  muy_lejos: "es muy lejos (la agenda abre hasta 60 días)",
  fuera_de_horario: "está fuera del horario de citas (lunes a viernes, 9:00 a. m. a 5:00 p. m., cada 30 minutos)",
  ocupado: "ese horario ya está ocupado",
};

/** Resultado para la herramienta de la IA (texto JSON corto). */
export function describeCheck(fecha, hora, busy, now = new Date(), lang = "es", cfg = AGENDA) {
  if (!hora) {
    const day = freeSlotsOnDay(fecha, busy, 16, now, cfg);
    if (day.length) return { disponible: true, fecha, horarios_libres: day.map((d) => ({ hora: localTimeString(d, cfg), texto: formatSlot(d, lang, cfg) })) };
    const base = localToUtc(fecha, "00:00", cfg) || now;
    const alt = freeSlots(base, busy, 3, now, cfg);
    return { disponible: false, motivo: "no hay espacio ese día", alternativas: alt.map((d) => ({ fecha: localDateString(d, cfg), hora: localTimeString(d, cfg), texto: formatSlot(d, lang, cfg) })) };
  }
  const date = localToUtc(fecha, hora, cfg);
  const res = checkSlot(date, busy, now, cfg);
  if (res.ok) return { disponible: true, fecha, hora, texto: formatSlot(date, lang, cfg) };
  const base = date && res.reason !== "muy_lejos" ? new Date(date.getTime() - 2 * 3600_000) : now;
  const alt = freeSlots(base, busy, 3, now, cfg);
  return { disponible: false, motivo: REASON_ES[res.reason] || res.reason, alternativas: alt.map((d) => ({ fecha: localDateString(d, cfg), hora: localTimeString(d, cfg), texto: formatSlot(d, lang, cfg) })) };
}

/* ---------- Base de datos ---------- */

/** Citas activas + bloqueos (almuerzo, vacaciones…) que se cruzan con el rango. */
export async function loadBusy(sql, from, to) {
  const rows = await sql`
    SELECT starts_at, ends_at FROM crm_appointments
    WHERE status = ANY(${ACTIVE_STATUSES}) AND starts_at < ${to.toISOString()} AND ends_at > ${from.toISOString()}`;
  let blocks = [];
  try {
    blocks = await sql`SELECT starts_at, ends_at FROM crm_agenda_blocks WHERE starts_at < ${to.toISOString()} AND ends_at > ${from.toISOString()}`;
  } catch { /* tabla de bloqueos aún no creada */ }
  return [...rows, ...blocks];
}

/** Cambia la cita a otro horario libre (sin chocar consigo misma). */
export async function rescheduleSlot(sql, id, fecha, hora, now = new Date(), lang = "es", cfg = AGENDA) {
  const date = localToUtc(fecha, hora, cfg);
  const from = new Date((date?.getTime() ?? now.getTime()) - 86_400_000), to = new Date((date?.getTime() ?? now.getTime()) + 86_400_000 * 3);
  const busy = (await sql`
    SELECT starts_at, ends_at FROM crm_appointments
    WHERE status = ANY(${ACTIVE_STATUSES}) AND id <> ${id} AND starts_at < ${to.toISOString()} AND ends_at > ${from.toISOString()}`);
  let blocks = [];
  try { blocks = await sql`SELECT starts_at, ends_at FROM crm_agenda_blocks WHERE starts_at < ${to.toISOString()} AND ends_at > ${from.toISOString()}`; } catch { /* */ }
  const all = [...busy, ...blocks];
  const res = checkSlot(date, all, now, cfg);
  if (!res.ok) {
    const alt = freeSlots(date ? new Date(date.getTime() - 2 * 3600_000) : now, all, 3, now, cfg);
    return { ok: false, error: REASON_ES[res.reason] || res.reason, alternativas: alt.map((d) => ({ fecha: localDateString(d, cfg), hora: localTimeString(d, cfg), texto: formatSlot(d, lang, cfg) })) };
  }
  const ends = new Date(date.getTime() + cfg.slotMinutes * 60_000);
  try {
    await sql`UPDATE crm_appointments SET starts_at=${date.toISOString()}, ends_at=${ends.toISOString()}, status='agendada', updated_at=NOW() WHERE id=${id}`;
    return { ok: true, texto: formatSlot(date, lang, cfg) };
  } catch (e) {
    if (String(e?.message || e).includes("crm_appointments_active_slot")) return { ok: false, error: "ese horario se acaba de ocupar" };
    throw e;
  }
}

const clean = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);

/**
 * Crea la cita si el horario sigue libre. Devuelve { ok, id?, texto?, error?, alternativas? }.
 * Un índice único parcial en la tabla impide dos citas activas a la misma hora aunque lleguen a la vez.
 */
export async function bookSlot(sql, input, now = new Date(), lang = "es", cfg = AGENDA) {
  const date = localToUtc(input.fecha, input.hora, cfg);
  const nombre = clean(input.nombre, 120);
  const telefono = clean(input.telefono, 40);
  const correo = clean(input.correo, 160);
  if (!nombre) return { ok: false, error: "falta el nombre de la persona" };
  if (!telefono && !correo) return { ok: false, error: "falta un teléfono o correo para enviarle el enlace" };
  const from = new Date((date?.getTime() ?? now.getTime()) - 86_400_000), to = new Date((date?.getTime() ?? now.getTime()) + 86_400_000 * 3);
  const busy = await loadBusy(sql, from, to);
  const res = checkSlot(date, busy, now, cfg);
  if (!res.ok) {
    const alt = freeSlots(date ? new Date(date.getTime() - 2 * 3600_000) : now, busy, 3, now, cfg);
    return { ok: false, error: REASON_ES[res.reason] || res.reason, alternativas: alt.map((d) => ({ fecha: localDateString(d, cfg), hora: localTimeString(d, cfg), texto: formatSlot(d, lang, cfg) })) };
  }
  const ends = new Date(date.getTime() + cfg.slotMinutes * 60_000);
  try {
    const rows = await sql`
      INSERT INTO crm_appointments (starts_at, ends_at, contact_name, contact_phone, contact_email, company, reason, channel, status, created_by)
      VALUES (${date.toISOString()}, ${ends.toISOString()}, ${nombre}, ${telefono || null}, ${correo || null},
              ${clean(input.empresa, 160) || null}, ${clean(input.motivo, 400) || "Demo"}, ${clean(input.canal, 30) || "web"}, 'agendada', 'axira')
      RETURNING id`;
    return { ok: true, id: String(rows[0]?.id ?? ""), fecha: input.fecha, hora: input.hora, texto: formatSlot(date, lang, cfg) };
  } catch (e) {
    if (String(e?.message || e).includes("crm_appointments_active_slot")) return { ok: false, error: "ese horario se acaba de ocupar" };
    throw e;
  }
}
