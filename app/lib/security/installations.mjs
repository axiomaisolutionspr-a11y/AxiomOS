// Módulo de cámaras y alarma para compañías de seguridad (clientes de AxiomAI).
// Cada "instalación" es un cliente de la compañía de seguridad: sus zonas, cámaras y panel de alarma.
// Fase simulada: no se conecta a equipos reales y NUNCA guarda usuarios ni contraseñas de cámaras.
// Puro (sin red ni navegador) para probarlo con `node --test`.

import { makeEvent } from "./adapters.mjs";
import { createCommandCenter, DEFAULT_RULES } from "./engine.mjs";

export const ALARM_MODES = Object.freeze({
  disarmed: { label: "Desarmada", help: "Solo pánico y humo generan alarma." },
  stay: { label: "Armada · presente", help: "Puertas, ventanas y cristales activos; los sensores de movimiento no." },
  away: { label: "Armada · total", help: "Todos los sensores activos." },
});

export const SENSOR_TYPES = Object.freeze({
  door: { label: "Puerta", perimeter: true, event: "door_forced", entryDelay: 30 },
  window: { label: "Ventana", perimeter: true, event: "door_forced", entryDelay: 0 },
  glass: { label: "Rotura de cristal", perimeter: true, event: "glass_break", entryDelay: 0 },
  motion: { label: "Movimiento", perimeter: false, event: "motion", entryDelay: 0 },
  smoke: { label: "Humo / fuego", always: true, event: "smoke", entryDelay: 0 },
  panic: { label: "Botón de pánico", always: true, event: "panic", entryDelay: 0 },
});

export const CAMERA_KINDS = Object.freeze({ domo: "Domo", bala: "Bala", ptz: "PTZ (mueve y hace zoom)", turret: "Torreta", nube: "Cámara de nube" });
export const CAMERA_PROTOCOLS = Object.freeze({ onvif: "ONVIF", rtsp: "RTSP", nube: "Nube del fabricante" });

export class InstallationError extends Error {}

const clean = (v, max = 120) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const slug = (v) => clean(v, 60).toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "x";
const uid = (prefix, taken) => { let i = 1; let id; do { id = `${prefix}-${i++}`; } while (taken.has(id)); return id; };

/** Detecta credenciales escritas donde no van (usuario:clave@, password=, token=...). */
export function containsCredentials(value) {
  const v = String(value ?? "");
  return /[^\s/@]+:[^\s/@]+@/.test(v) || /(pass(word)?|pwd|clave|contrase(n|ñ)a|token|secret|apikey|api_key)\s*[=:]/i.test(v);
}

/** Acepta una IP v4, un nombre de equipo o un dominio, con puerto opcional. Nada de rutas ni credenciales. */
export function validHost(value) {
  const v = clean(value, 255);
  if (!v) return true; // opcional en la fase simulada
  if (containsCredentials(v) || /[\s/\\?#]/.test(v)) return false;
  const [host, port, ...rest] = v.split(":");
  if (rest.length) return false;
  if (port !== undefined && !(/^\d{1,5}$/.test(port) && Number(port) > 0 && Number(port) < 65536)) return false;
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) return ipv4.slice(1).every((n) => Number(n) <= 255);
  return /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/i.test(host);
}

/**
 * Crea una instalación (cliente de la compañía de seguridad).
 * @param {{ id?: string, clientName: string, address?: string, zones?: Array<{ id?: string, name: string, restricted?: boolean }> }} input
 * @param {Set<string>} [taken]
 */
export function createInstallation({ id, clientName, address = "", zones = [] }, taken = new Set()) {
  const name = clean(clientName, 120);
  if (!name) throw new InstallationError("Escribe el nombre del cliente.");
  if (containsCredentials(address)) throw new InstallationError("No escribas contraseñas aquí.");
  const inst = { id: id || uid(`inst-${slug(name)}`, taken), clientName: name, address: clean(address, 200), zones: {}, cameras: [], sensors: [], alarm: { mode: "disarmed", changedAt: null, changedBy: null }, log: [] };
  for (const z of zones) addZone(inst, z);
  return inst;
}

/**
 * @param {any} inst
 * @param {{ id?: string, name: string, restricted?: boolean }} zone
 */
export function addZone(inst, { id, name, restricted = true }) {
  const n = clean(name, 60);
  if (!n) throw new InstallationError("Escribe el nombre de la zona.");
  const zid = id || uid(`z-${slug(n)}`, new Set(Object.keys(inst.zones)));
  inst.zones[zid] = { name: n, restricted: Boolean(restricted) };
  return zid;
}

/** Agrega una cámara. La conexión real (usuario/clave) se configura después en un lugar seguro, nunca aquí. */
export function addCamera(inst, input) {
  const name = clean(input.name, 80);
  if (!name) throw new InstallationError("Escribe el nombre de la cámara.");
  if (!inst.zones[input.zoneId]) throw new InstallationError("Escoge una zona.");
  for (const field of ["name", "brand", "host", "notes"]) if (containsCredentials(input[field])) throw new InstallationError("No escribas usuario ni contraseña de la cámara. Eso se configura después de forma segura.");
  if (!validHost(input.host)) throw new InstallationError("La dirección debe ser una IP o un nombre de equipo, por ejemplo 192.168.1.20 o 192.168.1.20:8000.");
  const kind = CAMERA_KINDS[input.kind] ? input.kind : "domo";
  const protocol = CAMERA_PROTOCOLS[input.protocol] ? input.protocol : "onvif";
  const camera = {
    id: uid("cam", new Set(inst.cameras.map((c) => c.id))), name, zoneId: input.zoneId, kind, protocol,
    brand: clean(input.brand, 60), host: clean(input.host, 255), ai: { person: input.ai?.person !== false, vehicle: Boolean(input.ai?.vehicle) },
    status: "online", connected: false,
  };
  inst.cameras.push(camera);
  return camera;
}

export function addSensor(inst, input) {
  const name = clean(input.name, 80);
  if (!name) throw new InstallationError("Escribe el nombre del sensor.");
  if (!inst.zones[input.zoneId]) throw new InstallationError("Escoge una zona.");
  if (!SENSOR_TYPES[input.type]) throw new InstallationError("Escoge el tipo de sensor.");
  const sensor = { id: uid("sen", new Set(inst.sensors.map((s) => s.id))), name, zoneId: input.zoneId, type: input.type };
  inst.sensors.push(sensor);
  return sensor;
}

export function removeDevice(inst, deviceId) {
  const before = inst.cameras.length + inst.sensors.length;
  inst.cameras = inst.cameras.filter((c) => c.id !== deviceId);
  inst.sensors = inst.sensors.filter((s) => s.id !== deviceId);
  return before !== inst.cameras.length + inst.sensors.length;
}

function log(inst, ts, kind, text) {
  inst.log.unshift({ ts, kind, text });
  if (inst.log.length > 200) inst.log.length = 200;
}

/** Arma o desarma. No pide ni guarda códigos de alarma (fase simulada). */
export function setAlarmMode(inst, mode, { by = "operador", ts = new Date().toISOString() } = {}) {
  if (!ALARM_MODES[mode]) throw new InstallationError("Modo de alarma desconocido.");
  const from = inst.alarm.mode;
  inst.alarm = { mode, changedAt: ts, changedBy: clean(by, 60) };
  log(inst, ts, "alarm", `${ALARM_MODES[mode].label} (antes: ${ALARM_MODES[from].label.toLowerCase()}) por ${clean(by, 60)}`);
  return inst.alarm;
}

/** ¿Este sensor dispara la alarma en el modo actual? */
export function sensorArmed(sensor, mode) {
  const t = SENSOR_TYPES[sensor.type];
  if (!t) return false;
  if (t.always) return true;
  if (mode === "away") return true;
  if (mode === "stay") return Boolean(t.perimeter);
  return false;
}

/** Mapa deviceId → { siteId, zoneId } que usan los adaptadores. */
export function deviceMap(inst) {
  const map = {};
  for (const c of inst.cameras) map[c.id] = { siteId: inst.id, zoneId: c.zoneId, kind: "camera", name: c.name };
  for (const s of inst.sensors) map[s.id] = { siteId: inst.id, zoneId: s.zoneId, kind: "sensor", name: s.name };
  return map;
}

// Reglas propias de alarma: un sensor armado que se activa es robo probable (P2);
// si además una cámara ve a una persona en esa zona, el motor lo sube a intrusión confirmada (P1).
export const ALARM_RULES = [
  ...DEFAULT_RULES.filter((r) => ["panic", "fire", "intrusion_confirmed"].includes(r.id)),
  { id: "alarm_burglary", priority: "P2", title: "Alarma de robo", when: (e) => e.extra?.alarm === true },
  { id: "alarm_person", priority: "P3", title: "Persona detectada con la alarma armada", when: (e) => e.type === "person_detected" && e.extra?.armed === true },
  ...DEFAULT_RULES.filter((r) => ["tamper", "device_offline"].includes(r.id)),
];

/** Motor de incidentes para una instalación (el mismo del Command Center, con reglas de alarma). */
export function createInstallationCenter(inst, options = {}) {
  return createCommandCenter({ id: inst.id, name: inst.clientName, tz: options.tz ?? "America/Puerto_Rico", zones: inst.zones }, { rules: ALARM_RULES, ...options });
}

/**
 * Simula que un sensor se activa. Devuelve lo que pasó:
 * { armed, entryDelay, result } donde result es lo que devolvió el motor (o null si solo se anotó).
 */
export function triggerSensor(inst, center, sensorId, { ts = new Date().toISOString(), honorEntryDelay = false } = {}) {
  const sensor = inst.sensors.find((s) => s.id === sensorId);
  if (!sensor) throw new InstallationError("No existe ese sensor.");
  const t = SENSOR_TYPES[sensor.type];
  const armed = sensorArmed(sensor, inst.alarm.mode);
  const zoneName = inst.zones[sensor.zoneId]?.name ?? sensor.zoneId;
  if (!armed) {
    log(inst, ts, "sensor", `${sensor.name} (${zoneName}) se activó con la alarma desarmada: solo se anota.`);
    return { armed: false, entryDelay: 0, result: null };
  }
  // Puerta de entrada: da tiempo a desarmar (como un panel real) antes de disparar.
  if (honorEntryDelay && t.entryDelay > 0) {
    log(inst, ts, "sensor", `${sensor.name} (${zoneName}) abierta: ${t.entryDelay} s para desarmar.`);
    return { armed: true, entryDelay: t.entryDelay, pending: true, result: null };
  }
  const event = makeEvent({ source: "sensor", deviceId: sensor.id, type: t.event, ts, extra: { alarm: !t.always, mode: inst.alarm.mode } }, deviceMap(inst));
  const result = center.ingest(event);
  log(inst, ts, "alarm", `ALARMA: ${sensor.name} (${zoneName})${result.incident ? ` → ${result.incident.id} ${result.incident.title}` : ""}`);
  return { armed: true, entryDelay: t.entryDelay, result };
}

/** Terminó el retardo de entrada: si siguen sin desarmar, se dispara la alarma. */
export function entryDelayExpired(inst, center, sensorId, { ts = new Date().toISOString() } = {}) {
  const sensor = inst.sensors.find((s) => s.id === sensorId);
  if (!sensor) return { armed: false, result: null };
  if (!sensorArmed(sensor, inst.alarm.mode)) {
    log(inst, ts, "alarm", `${sensor.name}: desarmada a tiempo, no hubo alarma.`);
    return { armed: false, result: null };
  }
  return triggerSensor(inst, center, sensorId, { ts });
}

/** Simula lo que ve una cámara con analítica: persona o vehículo, o que se quedó sin señal. */
export function cameraEvent(inst, center, cameraId, kind, { ts = new Date().toISOString(), confidence = 0.9 } = {}) {
  const cam = inst.cameras.find((c) => c.id === cameraId);
  if (!cam) throw new InstallationError("No existe esa cámara.");
  const zoneName = inst.zones[cam.zoneId]?.name ?? cam.zoneId;
  if (kind === "offline" || kind === "online") {
    cam.status = kind;
    if (kind === "online") { log(inst, ts, "camera", `${cam.name} volvió a conectarse.`); return { result: null }; }
    const result = center.ingest(makeEvent({ source: "onvif", deviceId: cam.id, type: "device_offline", ts }, deviceMap(inst)));
    log(inst, ts, "camera", `${cam.name} (${zoneName}) sin señal.`);
    return { result };
  }
  if (cam.status === "offline") throw new InstallationError("La cámara está sin señal.");
  const type = kind === "vehicle" ? "vehicle_detected" : "person_detected";
  if ((type === "person_detected" && !cam.ai.person) || (type === "vehicle_detected" && !cam.ai.vehicle)) {
    return { result: null, ignored: "Esta cámara no tiene activada esa detección." };
  }
  const armed = inst.alarm.mode !== "disarmed";
  const result = center.ingest(makeEvent({ source: "frigate", deviceId: cam.id, type, ts, confidence, extra: { armed } }, deviceMap(inst)));
  log(inst, ts, "camera", `${cam.name} (${zoneName}): ${type === "person_detected" ? "persona" : "vehículo"} detectado${armed ? " con la alarma armada" : ""}.`);
  return { result };
}

/** Instalación de ejemplo (datos ficticios) para el demo. */
export function demoInstallations() {
  const a = createInstallation({ id: "inst-farmacia", clientName: "Farmacia San Juan (demo)", address: "Calle Ficticia 123, San Juan", zones: [{ id: "frente", name: "Entrada principal", restricted: false }, { id: "almacen", name: "Almacén", restricted: true }, { id: "caja", name: "Caja", restricted: true }] });
  addCamera(a, { name: "Cámara entrada", zoneId: "frente", kind: "bala", protocol: "onvif", brand: "Hikvision", host: "192.168.1.21", ai: { person: true, vehicle: true } });
  addCamera(a, { name: "Cámara almacén", zoneId: "almacen", kind: "domo", protocol: "onvif", brand: "Dahua", host: "192.168.1.22" });
  addCamera(a, { name: "Cámara caja", zoneId: "caja", kind: "turret", protocol: "rtsp", brand: "Reolink", host: "192.168.1.23" });
  addSensor(a, { name: "Puerta principal", zoneId: "frente", type: "door" });
  addSensor(a, { name: "Cristal vitrina", zoneId: "frente", type: "glass" });
  addSensor(a, { name: "Movimiento almacén", zoneId: "almacen", type: "motion" });
  addSensor(a, { name: "Humo almacén", zoneId: "almacen", type: "smoke" });
  addSensor(a, { name: "Pánico caja", zoneId: "caja", type: "panic" });
  const b = createInstallation({ id: "inst-oficina", clientName: "Oficina Medina & Asociados (demo)", address: "Ave. Ejemplo 45, Caguas", zones: [{ id: "lobby", name: "Recepción", restricted: false }, { id: "oficinas", name: "Oficinas", restricted: true }] });
  addCamera(b, { name: "Cámara recepción", zoneId: "lobby", kind: "domo", protocol: "nube", brand: "Ring" });
  addSensor(b, { name: "Puerta recepción", zoneId: "lobby", type: "door" });
  addSensor(b, { name: "Movimiento oficinas", zoneId: "oficinas", type: "motion" });
  return [a, b];
}
