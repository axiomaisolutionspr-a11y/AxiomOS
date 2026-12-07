// Guarda eventos e incidentes reales de seguridad en Postgres (esquema axiomos_security).
// Recibe `q(text, params) → rows` para funcionar igual con Neon y con PGlite (pruebas).
// El motor (engine.mjs) decide; aquí solo se carga el contexto de la zona y se guarda el resultado.

import { randomBytes } from "node:crypto";
import { EVENT_TYPES, makeEvent } from "./adapters.mjs";
import { alertText, normalizePhone, sendTelnyxSms, shouldAlert } from "./alerts.mjs";
import { createInstallationCenter, SENSOR_TYPES, sensorArmed } from "./installations.mjs";

export class StoreError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const WINDOW_SECONDS = 120;
const newId = (prefix) => `${prefix}-${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;

/** Sitio con zonas y equipos. null si no existe. */
export async function loadSite(q, siteId) {
  const [site] = await q(`SELECT id, tenant_id, name, tz, address, alarm_mode, alert_phones FROM axiomos_security.sites WHERE id = $1`, [siteId]);
  if (!site) return null;
  const zones = {};
  for (const z of await q(`SELECT id, name, restricted, hours FROM axiomos_security.zones WHERE site_id = $1`, [siteId])) zones[z.id] = { name: z.name, restricted: z.restricted, hours: z.hours ?? undefined };
  const devices = {};
  for (const d of await q(`SELECT id, zone_id, kind, name, sensor_type, status FROM axiomos_security.devices WHERE site_id = $1`, [siteId])) devices[d.id] = { siteId, zoneId: d.zone_id, kind: d.kind, name: d.name, sensorType: d.sensor_type, status: d.status };
  return { ...site, zones, devices };
}

const iso = (v) => (v instanceof Date ? v.toISOString() : new Date(v).toISOString());

function rowToEvent(r) {
  return { id: r.id, ts: iso(r.occurred_at), source: r.source, deviceId: r.device_id, siteId: r.site_id, zoneId: r.zone_id, type: r.type, severity: r.severity, label: EVENT_TYPES[r.type]?.label ?? r.type, confidence: r.confidence, media: r.media ?? null, extra: r.extra ?? {} };
}

/**
 * Procesa un evento que llegó del puente local.
 * input: { siteId, deviceId, type, ts?, confidence?, source?, media?, raw? }
 * Devuelve { action, event, incident, alerts }.
 */
export async function ingestRealEvent(q, input, { env = process.env, fetchImpl = fetch, now = new Date() } = {}) {
  const site = await loadSite(q, String(input.siteId || ""));
  if (!site) throw new StoreError("Sitio desconocido", 404);
  const device = site.devices[String(input.deviceId || "")];
  if (!device) throw new StoreError("Equipo no registrado en este sitio", 404);
  if (!EVENT_TYPES[input.type]) throw new StoreError("Tipo de evento desconocido", 400);
  const ts = input.ts ? new Date(input.ts) : now;
  if (Number.isNaN(ts.getTime()) || Math.abs(ts.getTime() - now.getTime()) > 10 * 60 * 1000) throw new StoreError("Fecha del evento fuera de rango", 400);

  // ¿La alarma está armada para este equipo?
  let extra = {};
  if (device.kind === "door" || device.kind === "sensor") {
    const type = device.sensorType ?? (device.kind === "door" ? "door" : null);
    const armed = type ? sensorArmed({ type }, site.alarm_mode) : false;
    extra = { alarm: armed && !SENSOR_TYPES[type]?.always, mode: site.alarm_mode, armed };
    if (type && !armed) extra.ignoredReason = "alarma desarmada";
  } else if (device.kind === "camera") {
    extra = { armed: site.alarm_mode !== "disarmed", mode: site.alarm_mode };
  }

  const event = makeEvent({ source: input.source || (device.kind === "camera" ? "onvif" : "sensor"), deviceId: input.deviceId, type: input.type, ts: ts.toISOString(), confidence: input.confidence, media: input.media ?? null, extra }, site.devices);
  event.id = newId("evt");

  // Contexto de la zona: eventos recientes y el incidente abierto.
  const recentRows = await q(`SELECT * FROM axiomos_security.events WHERE site_id = $1 AND zone_id IS NOT DISTINCT FROM $2 AND occurred_at >= $3 ORDER BY occurred_at`, [site.id, event.zoneId, new Date(ts.getTime() - WINDOW_SECONDS * 1000).toISOString()]);
  const [openRow] = await q(`SELECT * FROM axiomos_security.incidents WHERE site_id = $1 AND zone_id IS NOT DISTINCT FROM $2 AND status NOT IN ('resolved','false_alarm') ORDER BY opened_at DESC LIMIT 1`, [site.id, event.zoneId]);

  const cc = createInstallationCenter({ id: site.id, clientName: site.name, zones: site.zones }, { tz: site.tz });
  cc.state.events.push(...recentRows.map(rowToEvent));
  let loadedTimeline = 0;
  if (openRow) {
    const linked = await q(`SELECT event_id FROM axiomos_security.incident_events WHERE incident_id = $1`, [openRow.id]);
    const timeline = await q(`SELECT at, kind, text FROM axiomos_security.incident_timeline WHERE incident_id = $1 ORDER BY id`, [openRow.id]);
    loadedTimeline = timeline.length;
    cc.state.incidents.push({
      id: openRow.id, siteId: site.id, zoneId: openRow.zone_id, zoneName: site.zones[openRow.zone_id]?.name ?? openRow.zone_id, priority: openRow.priority, title: openRow.title, ruleId: openRow.rule_id,
      status: openRow.status, openedAt: iso(openRow.opened_at), ackDueAt: iso(openRow.ack_due_at), eventIds: linked.map((l) => l.event_id), sop: openRow.sop ?? [], assignee: null,
      timeline: timeline.map((t) => ({ at: iso(t.at), kind: t.kind, text: t.text })),
    });
  }

  // Si el sensor está desarmado se anota el evento, pero no abre incidente.
  const result = extra.ignoredReason ? { event, incident: null, action: "logged" } : cc.ingest(event);
  if (result.action === "duplicate") return { action: "duplicate", event: result.event, incident: null, alerts: [] };

  await q(`INSERT INTO axiomos_security.events (id, site_id, zone_id, device_id, source, type, severity, confidence, occurred_at, media, extra, raw) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [event.id, site.id, event.zoneId, event.deviceId, event.source, event.type, event.severity, event.confidence, event.ts, event.media ? JSON.stringify(event.media) : null, JSON.stringify(event.extra ?? {}), input.raw ? JSON.stringify(input.raw).slice(0, 8000) : null]);
  await q(`UPDATE axiomos_security.devices SET last_seen_at = $2, status = CASE WHEN $3 = 'device_offline' THEN 'offline' ELSE 'online' END WHERE id = $1`, [event.deviceId, event.ts, event.type]);

  const inc = result.incident;
  if (inc) {
    if (result.action === "created") {
      inc.id = newId("INC");
      await q(`INSERT INTO axiomos_security.incidents (id, site_id, zone_id, priority, title, rule_id, status, opened_at, ack_due_at, sop) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [inc.id, site.id, inc.zoneId, inc.priority, inc.title, inc.ruleId, inc.status, inc.openedAt, inc.ackDueAt, JSON.stringify(inc.sop)]);
    } else if (result.action === "escalated") {
      await q(`UPDATE axiomos_security.incidents SET priority = $2, title = $3, rule_id = $4, sop = $5, ack_due_at = $6 WHERE id = $1`, [inc.id, inc.priority, inc.title, inc.ruleId, JSON.stringify(inc.sop), inc.ackDueAt]);
    }
    const known = new Set([...recentRows.map((r) => r.id), event.id]);
    for (const eid of inc.eventIds) if (known.has(eid)) await q(`INSERT INTO axiomos_security.incident_events (incident_id, event_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [inc.id, eid]);
    for (const t of inc.timeline.slice(loadedTimeline)) await q(`INSERT INTO axiomos_security.incident_timeline (incident_id, at, kind, actor, text) VALUES ($1,$2,$3,$4,$5)`, [inc.id, t.at, t.kind, "sistema", t.text]);
  }

  const alerts = shouldAlert(result.action, inc) ? await alertIncident(q, site, inc, { env, fetchImpl }) : [];
  return { action: result.action, event, incident: inc, alerts };
}

/** Manda el SMS a cada teléfono del sitio, una sola vez por incidente y prioridad. */
export async function alertIncident(q, site, incident, { env = process.env, fetchImpl = fetch } = {}) {
  const phones = [...new Set((site.alert_phones ?? []).map(normalizePhone).filter(Boolean))];
  const text = alertText(incident, site.name, { tz: site.tz });
  const out = [];
  for (const to of phones) {
    const reserved = await q(`INSERT INTO axiomos_security.alerts_sent (incident_id, priority, channel, to_phone, status) VALUES ($1,$2,'sms',$3,'sending') ON CONFLICT DO NOTHING RETURNING to_phone`, [incident.id, incident.priority, to]);
    if (!reserved.length) { out.push({ to, status: "already_sent" }); continue; }
    const r = await sendTelnyxSms({ to, text, env, fetchImpl });
    const status = r.sent ? "sent" : r.reason?.startsWith("Telnyx") || r.reason?.startsWith("No se pudo") ? "failed" : "skipped";
    await q(`UPDATE axiomos_security.alerts_sent SET status = $4, provider_id = $5, error = $6 WHERE incident_id = $1 AND priority = $2 AND channel = 'sms' AND to_phone = $3`, [incident.id, incident.priority, to, status, r.id ?? null, r.sent ? null : String(r.reason).slice(0, 200)]);
    out.push({ to, status, reason: r.sent ? undefined : r.reason });
  }
  return out;
}

/** Cambia el estado de un incidente (reconocer, cerrar con nota). */
export async function transitionIncident(q, incidentId, to, { by = "operador", reason = "", at = new Date().toISOString() } = {}) {
  const allowed = { open: ["acknowledged", "dispatched", "false_alarm", "resolved"], acknowledged: ["dispatched", "false_alarm", "resolved"], dispatched: ["on_scene", "resolved", "false_alarm"], on_scene: ["resolved", "false_alarm"] };
  const [row] = await q(`SELECT id, status FROM axiomos_security.incidents WHERE id = $1`, [incidentId]);
  if (!row) throw new StoreError("No existe ese incidente", 404);
  if (!allowed[row.status]?.includes(to)) throw new StoreError("Ese cambio no se permite en este momento");
  const closing = to === "resolved" || to === "false_alarm";
  const note = String(reason).trim().slice(0, 300);
  if (closing && !note) throw new StoreError("Hace falta una nota para cerrar");
  await q(`UPDATE axiomos_security.incidents SET status = $2, acknowledged_at = CASE WHEN $2 = 'acknowledged' THEN $3::timestamptz ELSE acknowledged_at END, closed_at = CASE WHEN $4 THEN $3::timestamptz ELSE closed_at END, close_reason = CASE WHEN $4 THEN $5 ELSE close_reason END WHERE id = $1`, [incidentId, to, at, closing, note || null]);
  await q(`INSERT INTO axiomos_security.incident_timeline (incident_id, at, kind, actor, text) VALUES ($1,$2,$3,$4,$5)`, [incidentId, at, to, String(by).slice(0, 60), note || to]);
}

export async function setSiteAlarmMode(q, siteId, mode) {
  if (!["disarmed", "stay", "away"].includes(mode)) throw new StoreError("Modo desconocido");
  const rows = await q(`UPDATE axiomos_security.sites SET alarm_mode = $2 WHERE id = $1 RETURNING id`, [siteId, mode]);
  if (!rows.length) throw new StoreError("Sitio desconocido", 404);
}

const slug = (v) => String(v ?? "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "x";

/** @param {any} q @param {{ tenantId?: string, name: string, address?: string, alertPhones?: string[] }} input */
export async function createSite(q, { tenantId = "axiomai", name, address = "", alertPhones = [] }) {
  const n = String(name ?? "").trim().slice(0, 120);
  if (!n) throw new StoreError("Escribe el nombre del cliente");
  const phones = alertPhones.map(normalizePhone);
  if (phones.some((p) => !p)) throw new StoreError("Revisa los teléfonos: deben ser de 10 dígitos, por ejemplo 787-555-0123");
  const id = `site-${slug(n)}-${randomBytes(2).toString("hex")}`;
  await q(`INSERT INTO axiomos_security.sites (id, tenant_id, name, address, alert_phones) VALUES ($1,$2,$3,$4,$5)`, [id, tenantId, n, String(address).slice(0, 200), phones]);
  return id;
}

export async function addSiteZone(q, siteId, { name, restricted = true }) {
  const n = String(name ?? "").trim().slice(0, 60);
  if (!n) throw new StoreError("Escribe el nombre de la zona");
  const id = `${slug(n)}-${randomBytes(2).toString("hex")}`;
  await q(`INSERT INTO axiomos_security.zones (id, site_id, name, restricted) VALUES ($1,$2,$3,$4)`, [id, siteId, n, Boolean(restricted)]);
  return id;
}

/** Registra un equipo. El id que devuelve es el que se pone en el puente local. Nunca guarda usuarios ni claves. */
/** @param {any} q @param {string} siteId @param {{ name: string, zoneId: string, kind: string, sensorType?: string | null, vendor?: string | null }} input */
export async function addSiteDevice(q, siteId, { name, zoneId, kind, sensorType = null, vendor = null }) {
  const n = String(name ?? "").trim().slice(0, 80);
  if (!n) throw new StoreError("Escribe el nombre del equipo");
  if (!["camera", "door", "sensor"].includes(kind)) throw new StoreError("Escoge cámara, puerta o sensor");
  if (kind === "sensor" && !SENSOR_TYPES[sensorType]) throw new StoreError("Escoge el tipo de sensor");
  if (/[^\s/@]+:[^\s/@]+@|pass(word)?\s*[=:]|clave\s*[=:]/i.test(`${n} ${vendor ?? ""}`)) throw new StoreError("No escribas usuarios ni contraseñas aquí");
  const id = `${kind === "camera" ? "cam" : kind === "door" ? "door" : "sen"}-${randomBytes(4).toString("hex")}`;
  await q(`INSERT INTO axiomos_security.devices (id, site_id, zone_id, kind, vendor, name, sensor_type) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [id, siteId, zoneId, kind, vendor ? String(vendor).slice(0, 60) : null, n, kind === "door" ? "door" : kind === "sensor" ? sensorType : null]);
  return id;
}

/** Todo lo que muestra la pantalla del CRM. */
export async function securityOverview(q, tenantId = "axiomai") {
  const sites = await q(`SELECT id, name, address, alarm_mode, alert_phones, tz FROM axiomos_security.sites WHERE tenant_id = $1 ORDER BY created_at`, [tenantId]);
  const ids = sites.map((s) => s.id);
  if (!ids.length) return { sites: [], zones: [], devices: [], incidents: [], events: [], alerts: [] };
  const zones = await q(`SELECT id, site_id, name, restricted FROM axiomos_security.zones WHERE site_id = ANY($1) ORDER BY name`, [ids]);
  const devices = await q(`SELECT id, site_id, zone_id, kind, name, sensor_type, vendor, status, last_seen_at FROM axiomos_security.devices WHERE site_id = ANY($1) ORDER BY name`, [ids]);
  const incidents = await q(`SELECT id, site_id, zone_id, priority, title, status, opened_at, ack_due_at, sop, close_reason FROM axiomos_security.incidents WHERE site_id = ANY($1) AND (status NOT IN ('resolved','false_alarm') OR closed_at > now() - interval '1 day') ORDER BY (status IN ('resolved','false_alarm')), priority, opened_at DESC LIMIT 50`, [ids]);
  const events = await q(`SELECT id, site_id, zone_id, device_id, type, occurred_at, extra FROM axiomos_security.events WHERE site_id = ANY($1) ORDER BY occurred_at DESC LIMIT 40`, [ids]);
  const alerts = await q(`SELECT a.incident_id, a.to_phone, a.status, a.error, a.created_at FROM axiomos_security.alerts_sent a JOIN axiomos_security.incidents i ON i.id = a.incident_id WHERE i.site_id = ANY($1) ORDER BY a.created_at DESC LIMIT 20`, [ids]);
  return { sites, zones, devices, incidents, events, alerts };
}

/** ¿Existen las tablas? (la migración puede no estar aplicada todavía). */
export async function securitySchemaReady(q) {
  const rows = await q(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = 'axiomos_security' AND ((table_name = 'sites' AND column_name = 'alarm_mode') OR (table_name = 'alerts_sent' AND column_name = 'to_phone'))`, []);
  return rows[0]?.n === 2;
}
