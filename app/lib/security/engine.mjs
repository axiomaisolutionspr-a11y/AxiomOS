// AxiomAI Security Command Center — motor de incidentes.
// Puro y determinista: recibe eventos normalizados (adapters.mjs) y un reloj,
// y devuelve incidentes, recomendaciones de despacho y resúmenes para Axira.

// ── Prioridades y tiempos de respuesta ──────────────────────────────────────
export const PRIORITIES = Object.freeze({
  P1: { rank: 1, label: "Crítica", ackSeconds: 60 },
  P2: { rank: 2, label: "Alta", ackSeconds: 180 },
  P3: { rank: 3, label: "Media", ackSeconds: 600 },
  P4: { rank: 4, label: "Baja", ackSeconds: 1800 },
});

// ── Reglas de correlación ───────────────────────────────────────────────────
// Cada regla mira el evento nuevo y los eventos recientes de la misma zona.
// La primera que coincide decide prioridad y título. El orden importa.
export const DEFAULT_RULES = [
  { id: "panic", priority: "P1", title: "Pánico activado", when: (e) => e.type === "panic" },
  { id: "fire", priority: "P1", title: "Posible fuego", when: (e) => e.type === "smoke" },
  {
    id: "intrusion_confirmed", priority: "P1", title: "Intrusión confirmada",
    when: (e, recent) => {
      const kinds = new Set([e.type, ...recent.map((r) => r.type)]);
      const breach = kinds.has("door_forced") || kinds.has("glass_break");
      return breach && kinds.has("person_detected");
    },
  },
  { id: "breach", priority: "P2", title: "Posible entrada forzada", when: (e) => e.type === "door_forced" || e.type === "glass_break" },
  { id: "tamper", priority: "P2", title: "Manipulación de equipo", when: (e) => e.type === "tamper" },
  {
    id: "after_hours_person", priority: "P2", title: "Persona en zona restringida fuera de horario",
    when: (e, _recent, ctx) => e.type === "person_detected" && ctx.zone?.restricted && !isOpen(ctx.zone, e.ts, ctx.tz),
  },
  {
    id: "repeated_denied", priority: "P3", title: "Intentos de acceso repetidos",
    when: (e, recent) => e.type === "access_denied" && recent.filter((r) => r.type === "access_denied" && r.deviceId === e.deviceId).length >= 2,
  },
  {
    id: "after_hours_motion", priority: "P3", title: "Movimiento fuera de horario",
    when: (e, _recent, ctx) => e.type === "motion" && ctx.zone?.restricted && !isOpen(ctx.zone, e.ts, ctx.tz),
  },
  { id: "robot_alarm", priority: "P3", title: "El robot reportó una alarma", when: (e) => e.type === "robot_alarm" },
  { id: "door_held", priority: "P3", title: "Puerta abierta demasiado tiempo", when: (e) => e.type === "door_held" },
  { id: "missed_checkpoint", priority: "P3", title: "Ronda incompleta", when: (e) => e.type === "checkpoint_missed" },
  { id: "device_offline", priority: "P4", title: "Equipo desconectado", when: (e) => e.type === "device_offline" },
  { id: "robot_battery", priority: "P4", title: "Robot con batería baja", when: (e) => e.type === "robot_low_battery" },
];

// ── Horario ─────────────────────────────────────────────────────────────────
/** Hora local (0-23) y día (0 = domingo) en la zona horaria del sitio. */
export function localClock(ts, tz = "America/Puerto_Rico") {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23", weekday: "short" }).formatToParts(new Date(ts));
  const hour = Number(parts.find((p) => p.type === "hour").value);
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.find((p) => p.type === "weekday").value);
  return { hour, day };
}

/** zone.hours = { days: [1..5], open: 7, close: 19 }. Sin horario → siempre cerrado si es restringida. */
export function isOpen(zone, ts, tz) {
  if (!zone?.hours) return false;
  const { hour, day } = localClock(ts, tz);
  const { days = [0, 1, 2, 3, 4, 5, 6], open, close } = zone.hours;
  return days.includes(day) && hour >= open && hour < close;
}

// ── Ciclo de vida de un incidente ───────────────────────────────────────────
export const TRANSITIONS = Object.freeze({
  open: ["acknowledged", "false_alarm"],
  acknowledged: ["dispatched", "resolved", "false_alarm"],
  dispatched: ["on_scene", "resolved", "false_alarm"],
  on_scene: ["resolved"],
  resolved: [],
  false_alarm: [],
});

export const STATUS_LABELS = Object.freeze({
  open: "Abierto", acknowledged: "Reconocido", dispatched: "Despachado", on_scene: "En escena", resolved: "Resuelto", false_alarm: "Falsa alarma",
});

/** Pasos del procedimiento (SOP) según la regla que abrió el incidente. */
export const SOPS = {
  panic: ["Llamar al guardia o al cliente que activó el pánico", "Si no contesta: llamar al 911", "Enviar la unidad más cercana", "Grabar video de la zona"],
  fire: ["Verificar por cámara", "Llamar al 911 / bomberos", "Avisar al contacto del edificio", "Activar evacuación si se confirma"],
  intrusion_confirmed: ["Verificar por video en vivo", "Llamar al 911 (Policía de PR)", "Enviar unidad o robot a observar sin intervenir", "Avisar al contacto del cliente", "Conservar el video como evidencia"],
  breach: ["Verificar por cámara la puerta o cristal", "Enviar robot o guardia a verificar", "Avisar al contacto del cliente"],
  alarm_burglary: ["Verificar por cámara la zona del sensor", "Llamar al cliente y pedir su palabra clave", "Si no contesta o no da la palabra: enviar unidad y avisar a la Policía", "Documentar el resultado"],
  alarm_person: ["Verificar por video si es personal autorizado", "Llamar al cliente para confirmar", "Si no se confirma: tratar como intrusión"],
  default: ["Verificar por cámara", "Decidir: despachar o cerrar como falsa alarma", "Documentar"],
};

export class IncidentError extends Error {}

/**
 * Crea el estado del Command Center.
 * site: { id, tz, zones: { [zoneId]: { name, restricted, hours, x, y } } }
 * options: { windowSeconds, dedupeSeconds, rules }
 */
export function createCommandCenter(site, options = {}) {
  const windowMs = (options.windowSeconds ?? 120) * 1000;
  const dedupeMs = (options.dedupeSeconds ?? 60) * 1000;
  const rules = options.rules ?? DEFAULT_RULES;
  const state = { site, events: [], incidents: [], seq: 0 };
  // Estos se repiten a propósito (intentos, marcas de ronda): nunca se descartan como duplicados.
  const neverDedupe = new Set(["access_denied", "access_granted", "checkpoint_scan"]);

  function recentInZone(e) {
    const t = Date.parse(e.ts);
    return state.events.filter((r) => r.zoneId === e.zoneId && r.id !== e.id && t - Date.parse(r.ts) <= windowMs && t >= Date.parse(r.ts));
  }

  function activeIncidentFor(zoneId) {
    return state.incidents.find((i) => i.zoneId === zoneId && !["resolved", "false_alarm"].includes(i.status));
  }

  /** Procesa un evento. Devuelve { event, incident, action: "created"|"escalated"|"attached"|"duplicate"|"logged" }. */
  function ingest(event) {
    if (!event) return { event: null, incident: null, action: "ignored" };
    const t = Date.parse(event.ts);
    const dup = !neverDedupe.has(event.type) && state.events.find((r) => r.deviceId === event.deviceId && r.type === event.type && Math.abs(t - Date.parse(r.ts)) < dedupeMs);
    if (dup) return { event: dup, incident: null, action: "duplicate" };
    state.events.push(event);
    if (state.events.length > 5000) state.events.splice(0, state.events.length - 5000);

    const zone = site.zones?.[event.zoneId];
    const recent = recentInZone(event);
    const rule = rules.find((r) => r.when(event, recent, { zone, tz: site.tz }));
    const existing = activeIncidentFor(event.zoneId);

    if (existing) {
      existing.eventIds.push(event.id);
      addTimeline(existing, event.ts, "event", `${event.label} (${event.deviceId})`);
      if (rule && PRIORITIES[rule.priority].rank < PRIORITIES[existing.priority].rank) {
        addTimeline(existing, event.ts, "escalated", `Sube de ${existing.priority} a ${rule.priority}: ${rule.title}`);
        existing.priority = rule.priority;
        existing.title = rule.title;
        existing.ruleId = rule.id;
        existing.sop = SOPS[rule.id] ?? SOPS.default;
        existing.ackDueAt = new Date(Math.min(Date.parse(existing.ackDueAt), t + PRIORITIES[rule.priority].ackSeconds * 1000)).toISOString();
        return { event, incident: existing, action: "escalated" };
      }
      return { event, incident: existing, action: "attached" };
    }
    if (!rule) return { event, incident: null, action: "logged" };

    const incident = {
      id: `INC-${String(++state.seq).padStart(4, "0")}`,
      siteId: event.siteId ?? site.id,
      zoneId: event.zoneId,
      zoneName: zone?.name ?? event.zoneId ?? "Sin zona",
      priority: rule.priority,
      title: rule.title,
      ruleId: rule.id,
      status: "open",
      openedAt: event.ts,
      ackDueAt: new Date(t + PRIORITIES[rule.priority].ackSeconds * 1000).toISOString(),
      eventIds: [...recent.map((r) => r.id), event.id],
      sop: SOPS[rule.id] ?? SOPS.default,
      assignee: null,
      timeline: [],
    };
    addTimeline(incident, event.ts, "opened", `${rule.title} — ${event.label} (${event.deviceId})`);
    state.incidents.push(incident);
    return { event, incident, action: "created" };
  }

  /**
   * @param {string} incidentId
   * @param {string} to
   * @param {{ at?: string, by?: string, reason?: string, assignee?: { id: string, name: string } }} [opts]
   */
  function transition(incidentId, to, { at = new Date().toISOString(), by = "operador", reason, assignee } = {}) {
    const inc = state.incidents.find((i) => i.id === incidentId);
    if (!inc) throw new IncidentError(`No existe ${incidentId}`);
    if (!TRANSITIONS[inc.status].includes(to)) throw new IncidentError(`No se puede pasar de ${inc.status} a ${to}`);
    if ((to === "false_alarm" || to === "resolved") && !reason?.trim()) throw new IncidentError("Hace falta una nota para cerrar el incidente");
    if (to === "dispatched" && !assignee) throw new IncidentError("Hace falta a quién se despacha");
    inc.status = to;
    if (assignee) inc.assignee = assignee;
    if (to === "acknowledged") inc.acknowledgedAt = at;
    if (to === "resolved" || to === "false_alarm") inc.closedAt = at;
    addTimeline(inc, at, to, `${STATUS_LABELS[to]} por ${by}${assignee ? ` → ${assignee.name}` : ""}${reason ? `: ${reason}` : ""}`);
    return inc;
  }

  /** Incidentes abiertos que pasaron su tiempo de reconocimiento. */
  function overdue(now = new Date().toISOString()) {
    return state.incidents.filter((i) => i.status === "open" && Date.parse(now) > Date.parse(i.ackDueAt));
  }

  /** Cola ordenada: prioridad, luego el más viejo primero. */
  function queue() {
    return state.incidents
      .filter((i) => !["resolved", "false_alarm"].includes(i.status))
      .sort((a, b) => PRIORITIES[a.priority].rank - PRIORITIES[b.priority].rank || Date.parse(a.openedAt) - Date.parse(b.openedAt));
  }

  return { state, ingest, transition, overdue, queue };
}

function addTimeline(inc, at, kind, text) {
  inc.timeline.push({ at, kind, text });
}

/** Zona del plano que contiene el punto (x, y), o null. Para ubicar robots y guardias. */
export function zoneAt(site, x, y) {
  for (const [id, z] of Object.entries(site.zones ?? {})) {
    if (Math.abs(x - z.x) <= z.w / 2 && Math.abs(y - z.y) <= z.h / 2) return id;
  }
  return null;
}

// ── Despacho: recomendar el recurso más adecuado ────────────────────────────
/**
 * assets: [{ id, name, kind: "robot"|"guard", status, battery?, x, y, speed (m/s) }]
 * Robot: solo si está libre/patrullando y tiene ≥ 25 % de batería.
 * Guardia: solo si está en turno y libre. En P1 se prefiere guardia humano.
 */
export function recommendDispatch(incident, zone, assets) {
  if (!zone) return [];
  const options = assets
    .filter((a) => (a.kind === "robot" ? ["idle", "patrolling"].includes(a.status) && (a.battery ?? 0) >= 0.25 : a.status === "available"))
    .map((a) => {
      const meters = Math.hypot(a.x - zone.x, a.y - zone.y);
      const etaSeconds = Math.round(meters / (a.speed || 1.2));
      let score = etaSeconds;
      if (incident.priority === "P1" && a.kind === "robot") score += 120; // un robot no reemplaza a una persona en P1
      return { assetId: a.id, name: a.name, kind: a.kind, meters: Math.round(meters), etaSeconds, score };
    })
    .sort((a, b) => a.score - b.score);
  return options;
}

// ── Rondas de guardias ──────────────────────────────────────────────────────
/** tour: { checkpoints: [{ id, name, everyMinutes }] }, scans: [{ checkpointId, ts }]. */
export function missedCheckpoints(tour, scans, now, graceMinutes = 5) {
  const nowMs = Date.parse(now);
  return tour.checkpoints.flatMap((cp) => {
    const last = scans.filter((s) => s.checkpointId === cp.id).map((s) => Date.parse(s.ts)).sort((a, b) => b - a)[0];
    const reference = last ?? Date.parse(tour.startedAt);
    const lateBy = Math.round((nowMs - reference) / 60000 - cp.everyMinutes);
    return lateBy > graceMinutes ? [{ checkpointId: cp.id, name: cp.name, lateByMinutes: lateBy, lastScanAt: last ? new Date(last).toISOString() : null }] : [];
  });
}

// ── Lo que Axira le dice al operador o al cliente ───────────────────────────
const fmtTime = (ts, tz) => new Intl.DateTimeFormat("es-PR", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(ts));

export function axiraIncidentMessage(incident, { tz = "America/Puerto_Rico", audience = "operador" } = {}) {
  const hora = fmtTime(incident.openedAt, tz);
  if (audience === "cliente") {
    // Al cliente: sin detalles técnicos ni nombres de dispositivos.
    return `Hola, le escribe Axira de AxiomAI Security. A las ${hora} detectamos "${incident.title.toLowerCase()}" en ${incident.zoneName}. Nuestro equipo ya lo está atendiendo (estado: ${STATUS_LABELS[incident.status].toLowerCase()}). Le avisamos en cuanto haya novedades.`;
  }
  const pasos = incident.sop.slice(0, 3).map((p, i) => `${i + 1}. ${p}`).join("\n");
  return `${incident.priority} · ${incident.title} en ${incident.zoneName} (${hora}). ${incident.eventIds.length} evento(s) relacionado(s).\nSiguientes pasos:\n${pasos}`;
}

/** Reporte de turno (DAR) en texto simple. */
export function shiftReport(cc, { from, to, tz = "America/Puerto_Rico" }) {
  const a = Date.parse(from), b = Date.parse(to);
  const inRange = (ts) => Date.parse(ts) >= a && Date.parse(ts) < b;
  const incidents = cc.state.incidents.filter((i) => inRange(i.openedAt));
  const events = cc.state.events.filter((e) => inRange(e.ts));
  const byStatus = (s) => incidents.filter((i) => i.status === s).length;
  const acks = incidents.filter((i) => i.acknowledgedAt).map((i) => (Date.parse(i.acknowledgedAt) - Date.parse(i.openedAt)) / 1000);
  const avgAck = acks.length ? Math.round(acks.reduce((x, y) => x + y, 0) / acks.length) : null;
  const lines = [
    `Reporte de turno — ${fmtTime(from, tz)} a ${fmtTime(to, tz)}`,
    `Eventos recibidos: ${events.length}`,
    `Incidentes: ${incidents.length} (P1: ${incidents.filter((i) => i.priority === "P1").length}, P2: ${incidents.filter((i) => i.priority === "P2").length})`,
    `Resueltos: ${byStatus("resolved")} · Falsas alarmas: ${byStatus("false_alarm")} · Abiertos: ${incidents.length - byStatus("resolved") - byStatus("false_alarm")}`,
    `Tiempo promedio de reconocimiento: ${avgAck === null ? "sin datos" : `${avgAck} s`}`,
  ];
  for (const i of incidents) lines.push(`• ${i.id} ${i.priority} ${i.title} — ${i.zoneName} — ${STATUS_LABELS[i.status]}`);
  return lines.join("\n");
}
