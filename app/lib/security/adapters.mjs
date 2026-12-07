// AxiomAI Security Command Center — adaptadores de eventos.
// Convierten lo que manda cada fuente (cámaras ONVIF, Frigate, control de acceso,
// sensores, robots, guardias) a un solo formato: SecurityEvent.
// Sin dependencias y sin red: se pueden probar con `node --test`.

/** Tipos normalizados y su severidad base (1 = crítica, 5 = informativa). */
export const EVENT_TYPES = Object.freeze({
  panic: { severity: 1, label: "Botón de pánico" },
  door_forced: { severity: 2, label: "Puerta forzada" },
  glass_break: { severity: 2, label: "Rotura de cristal" },
  smoke: { severity: 1, label: "Humo / fuego" },
  person_detected: { severity: 3, label: "Persona detectada" },
  vehicle_detected: { severity: 4, label: "Vehículo detectado" },
  motion: { severity: 4, label: "Movimiento" },
  door_held: { severity: 3, label: "Puerta abierta demasiado tiempo" },
  access_denied: { severity: 4, label: "Acceso denegado" },
  access_granted: { severity: 5, label: "Acceso permitido" },
  tamper: { severity: 2, label: "Manipulación de dispositivo" },
  device_offline: { severity: 3, label: "Dispositivo desconectado" },
  robot_alarm: { severity: 3, label: "Alarma de robot" },
  robot_low_battery: { severity: 4, label: "Batería baja de robot" },
  robot_telemetry: { severity: 5, label: "Telemetría de robot" },
  checkpoint_scan: { severity: 5, label: "Ronda: punto marcado" },
  checkpoint_missed: { severity: 3, label: "Ronda: punto no marcado" },
});

export class AdapterError extends Error {}

let seq = 0;
const nextId = (prefix) => `${prefix}-${Date.now().toString(36)}-${(++seq).toString(36)}`;

function toIso(value) {
  const d = value instanceof Date ? value : new Date(value ?? Date.now());
  if (Number.isNaN(d.getTime())) throw new AdapterError("Fecha inválida");
  return d.toISOString();
}

function clampConfidence(v) {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(1, n > 1 ? n / 100 : n));
}

/** Arma un SecurityEvent y valida lo mínimo. `devices` mapea deviceId → { siteId, zoneId }. */
export function makeEvent({ source, deviceId, type, ts, confidence, media, extra, raw, zoneId }, devices = {}) {
  if (!EVENT_TYPES[type]) throw new AdapterError(`Tipo de evento desconocido: ${type}`);
  if (!deviceId) throw new AdapterError("Falta deviceId");
  const device = devices[deviceId] ?? {};
  // Equipos móviles (robots) mandan la zona donde están; los fijos la toman del registro.
  return {
    id: nextId("evt"),
    ts: toIso(ts),
    source,
    deviceId: String(deviceId),
    siteId: device.siteId ?? null,
    zoneId: zoneId ?? device.zoneId ?? null,
    type,
    severity: EVENT_TYPES[type].severity,
    label: EVENT_TYPES[type].label,
    confidence: clampConfidence(confidence),
    media: media ?? null,
    extra: extra ?? {},
    raw: raw ?? null,
  };
}

// ── ONVIF (Profile S/T, notificaciones de eventos) ──────────────────────────
// Recibe la notificación ya convertida de XML a objeto: { topic, source: {...}, data: {...}, utcTime }.
const ONVIF_TOPICS = [
  [/CellMotionDetector\/Motion|MotionAlarm/i, "IsMotion", "motion"],
  [/ObjectDetection\/Human|Human|Person/i, null, "person_detected"],
  [/ObjectDetection\/Vehicle|Vehicle/i, null, "vehicle_detected"],
  [/Tamper/i, "IsTamper", "tamper"],
  [/GlassBreak/i, null, "glass_break"],
];

export function fromOnvif(msg, devices) {
  if (!msg?.topic) throw new AdapterError("ONVIF: falta topic");
  const deviceId = msg.deviceId ?? msg.source?.VideoSourceConfigurationToken ?? msg.source?.Source;
  for (const [re, flag, type] of ONVIF_TOPICS) {
    if (!re.test(msg.topic)) continue;
    if (flag && msg.data && String(msg.data[flag]).toLowerCase() === "false") return null; // fin del evento
    return makeEvent({ source: "onvif", deviceId, type, ts: msg.utcTime, confidence: msg.data?.Likelihood, raw: msg }, devices);
  }
  return null; // tema que no nos interesa
}

// ── Frigate NVR (MQTT `frigate/events`) ─────────────────────────────────────
// { type: "new"|"update"|"end", after: { id, camera, label, top_score, start_time, current_zones } }
const FRIGATE_LABELS = { person: "person_detected", car: "vehicle_detected", truck: "vehicle_detected", motorcycle: "vehicle_detected" };

export function fromFrigate(msg, devices) {
  const after = msg?.after;
  if (!after?.camera) throw new AdapterError("Frigate: falta after.camera");
  if (msg.type !== "new") return null; // solo el inicio; las actualizaciones no crean eventos nuevos
  const type = FRIGATE_LABELS[after.label];
  if (!type) return null;
  return makeEvent({
    source: "frigate",
    deviceId: after.camera,
    type,
    ts: after.start_time ? after.start_time * 1000 : undefined,
    confidence: after.top_score ?? after.score,
    media: { clipId: after.id, zones: after.current_zones ?? [] },
    raw: msg,
  }, devices);
}

// ── Control de acceso (formato neutro: Brivo / Avigilon Alta / Genetec se mapean aquí) ──
const ACCESS_KINDS = { forced: "door_forced", held: "door_held", denied: "access_denied", granted: "access_granted", tamper: "tamper" };

export function fromAccess(msg, devices) {
  const type = ACCESS_KINDS[msg?.kind];
  if (!type) throw new AdapterError(`Acceso: tipo desconocido ${msg?.kind}`);
  return makeEvent({ source: "access", deviceId: msg.doorId, type, ts: msg.ts, extra: { credentialHolder: msg.holder ?? null }, raw: msg }, devices);
}

// ── Sensores (intrusión, humo, pánico) ───────────────────────────────────────
const SENSOR_KINDS = { glass: "glass_break", smoke: "smoke", panic: "panic", motion: "motion", tamper: "tamper", offline: "device_offline" };

export function fromSensor(msg, devices) {
  const type = SENSOR_KINDS[msg?.kind];
  if (!type) throw new AdapterError(`Sensor: tipo desconocido ${msg?.kind}`);
  return makeEvent({ source: "sensor", deviceId: msg.sensorId, type, ts: msg.ts, raw: msg }, devices);
}

// ── Robots (contrato neutro: Spot, Unitree o ROS 2 pasan por un puente que manda esto) ──
// { robotId, kind: "alarm"|"battery"|"telemetry", detection?, battery?, pose?, ts }
export function fromRobot(msg, devices) {
  if (!msg?.robotId) throw new AdapterError("Robot: falta robotId");
  const base = { source: "robot", deviceId: msg.robotId, ts: msg.ts, raw: msg, zoneId: msg.zoneId };
  if (msg.kind === "alarm") {
    const type = msg.detection === "person" ? "person_detected" : "robot_alarm";
    return makeEvent({ ...base, type, confidence: msg.confidence, media: msg.snapshotUrl ? { snapshotUrl: msg.snapshotUrl } : null, extra: { pose: msg.pose ?? null } }, devices);
  }
  if (msg.kind === "battery") {
    if (Number(msg.battery) > 0.2) return null;
    return makeEvent({ ...base, type: "robot_low_battery", extra: { battery: Number(msg.battery) } }, devices);
  }
  if (msg.kind === "telemetry") return makeEvent({ ...base, type: "robot_telemetry", extra: { pose: msg.pose ?? null, battery: msg.battery ?? null } }, devices);
  throw new AdapterError(`Robot: tipo desconocido ${msg.kind}`);
}

// ── Guardias (marcar punto de ronda con NFC/QR, o pánico desde el teléfono) ──
export function fromGuard(msg, devices) {
  if (msg?.kind === "panic") return makeEvent({ source: "guard", deviceId: msg.checkpointId ?? msg.guardId, type: "panic", ts: msg.ts, extra: { guardId: msg.guardId }, raw: msg }, devices);
  if (msg?.kind === "scan") return makeEvent({ source: "guard", deviceId: msg.checkpointId, type: "checkpoint_scan", ts: msg.ts, extra: { guardId: msg.guardId }, raw: msg }, devices);
  throw new AdapterError(`Guardia: tipo desconocido ${msg?.kind}`);
}

export const ADAPTERS = { onvif: fromOnvif, frigate: fromFrigate, access: fromAccess, sensor: fromSensor, robot: fromRobot, guard: fromGuard };

/** Punto de entrada único: normalize("frigate", payload, devices) → SecurityEvent | null. */
export function normalize(source, payload, devices) {
  const fn = ADAPTERS[source];
  if (!fn) throw new AdapterError(`Fuente desconocida: ${source}`);
  return fn(payload, devices);
}
