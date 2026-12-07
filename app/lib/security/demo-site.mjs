// Sitio de demostración (datos ficticios): un centro de distribución en Caguas, PR.
// Coordenadas en metros sobre un plano de 200 × 120.

export const DEMO_SITE = {
  id: "demo-caguas",
  name: "Centro de Distribución Demo · Caguas",
  tz: "America/Puerto_Rico",
  width: 200,
  height: 120,
  zones: {
    lobby: { name: "Recepción", restricted: false, hours: { days: [1, 2, 3, 4, 5], open: 7, close: 19 }, x: 30, y: 95, w: 40, h: 25 },
    office: { name: "Oficinas", restricted: true, hours: { days: [1, 2, 3, 4, 5], open: 8, close: 18 }, x: 30, y: 55, w: 40, h: 30 },
    warehouse: { name: "Almacén", restricted: true, hours: { days: [1, 2, 3, 4, 5, 6], open: 6, close: 22 }, x: 115, y: 60, w: 90, h: 70 },
    servers: { name: "Cuarto de servidores", restricted: true, x: 30, y: 20, w: 40, h: 25 },
    dock: { name: "Muelle de carga", restricted: true, hours: { days: [1, 2, 3, 4, 5, 6], open: 6, close: 20 }, x: 180, y: 15, w: 35, h: 25 },
    parking: { name: "Estacionamiento", restricted: false, x: 115, y: 108, w: 160, h: 18 },
  },
};

export const DEMO_DEVICES = {
  "cam-lobby": { siteId: "demo-caguas", zoneId: "lobby", kind: "camera", name: "Cámara Recepción" },
  "cam-office": { siteId: "demo-caguas", zoneId: "office", kind: "camera", name: "Cámara Oficinas" },
  "cam-warehouse-1": { siteId: "demo-caguas", zoneId: "warehouse", kind: "camera", name: "Cámara Almacén 1" },
  "cam-warehouse-2": { siteId: "demo-caguas", zoneId: "warehouse", kind: "camera", name: "Cámara Almacén 2" },
  "cam-dock": { siteId: "demo-caguas", zoneId: "dock", kind: "camera", name: "Cámara Muelle" },
  "cam-parking": { siteId: "demo-caguas", zoneId: "parking", kind: "camera", name: "Cámara Estacionamiento" },
  "door-servers": { siteId: "demo-caguas", zoneId: "servers", kind: "door", name: "Puerta Servidores" },
  "door-dock": { siteId: "demo-caguas", zoneId: "dock", kind: "door", name: "Puerta Muelle" },
  "door-office": { siteId: "demo-caguas", zoneId: "office", kind: "door", name: "Puerta Oficinas" },
  "glass-office": { siteId: "demo-caguas", zoneId: "office", kind: "sensor", name: "Sensor cristal Oficinas" },
  "smoke-warehouse": { siteId: "demo-caguas", zoneId: "warehouse", kind: "sensor", name: "Detector humo Almacén" },
  "cp-lobby": { siteId: "demo-caguas", zoneId: "lobby", kind: "checkpoint", name: "Punto Recepción" },
  "cp-dock": { siteId: "demo-caguas", zoneId: "dock", kind: "checkpoint", name: "Punto Muelle" },
  "cp-servers": { siteId: "demo-caguas", zoneId: "servers", kind: "checkpoint", name: "Punto Servidores" },
  "robot-1": { siteId: "demo-caguas", zoneId: "warehouse", kind: "robot", name: "Centinela 1" },
};

export const DEMO_GUARDS = [
  { id: "g-1", name: "Guardia Rivera (demo)", kind: "guard", status: "available", x: 30, y: 100, speed: 1.4 },
  { id: "g-2", name: "Guardia Torres (demo)", kind: "guard", status: "available", x: 150, y: 105, speed: 1.4 },
];

export const DEMO_TOUR = {
  id: "tour-noche",
  startedAt: "2026-12-07T02:00:00.000Z",
  checkpoints: [
    { id: "cp-lobby", name: "Recepción", everyMinutes: 60 },
    { id: "cp-dock", name: "Muelle", everyMinutes: 60 },
    { id: "cp-servers", name: "Servidores", everyMinutes: 120 },
  ],
};

export const PATROL_ROUTE = [
  { x: 115, y: 60, name: "Almacén", dwellSeconds: 20 },
  { x: 180, y: 15, name: "Muelle", dwellSeconds: 20 },
  { x: 115, y: 108, name: "Estacionamiento", dwellSeconds: 10 },
  { x: 30, y: 20, name: "Servidores", dwellSeconds: 15 },
];

/**
 * Guion de la demo (segundos desde el inicio). Cada paso es [segundo, fuente, payload].
 * Cuenta una historia: falsa alarma en el estacionamiento, intrusión en el muelle
 * (puerta forzada + persona) y una puerta que se queda abierta.
 */
export const DEMO_SCRIPT = [
  [5, "frigate", { type: "new", after: { id: "clip-001", camera: "cam-parking", label: "car", top_score: 0.88 } }],
  [14, "access", { kind: "denied", doorId: "door-servers", holder: "Tarjeta desconocida" }],
  [18, "access", { kind: "denied", doorId: "door-servers", holder: "Tarjeta desconocida" }],
  [22, "access", { kind: "denied", doorId: "door-servers", holder: "Tarjeta desconocida" }],
  [40, "access", { kind: "forced", doorId: "door-dock" }],
  [52, "frigate", { type: "new", after: { id: "clip-002", camera: "cam-dock", label: "person", top_score: 0.93, current_zones: ["muelle"] } }],
  [75, "onvif", { topic: "tns1:RuleEngine/CellMotionDetector/Motion", deviceId: "cam-office", data: { IsMotion: "true" } }],
  [95, "access", { kind: "held", doorId: "door-office" }],
];
