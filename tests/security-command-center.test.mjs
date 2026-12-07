import test from "node:test";
import assert from "node:assert/strict";
import { normalize, fromOnvif, fromFrigate, fromRobot, AdapterError, EVENT_TYPES } from "../app/lib/security/adapters.mjs";
import { createCommandCenter, recommendDispatch, zoneAt, missedCheckpoints, axiraIncidentMessage, shiftReport, isOpen, IncidentError } from "../app/lib/security/engine.mjs";
import { createRobot, assignMission, tick, respondTo, simulatedDetection, MissionError } from "../app/lib/security/robots.mjs";
import { DEMO_SITE, DEMO_DEVICES, DEMO_GUARDS, DEMO_TOUR, DEMO_SCRIPT, PATROL_ROUTE } from "../app/lib/security/demo-site.mjs";

// Lunes 7 de diciembre de 2026, 11:00 p. m. en PR (03:00 UTC del martes).
const NIGHT = Date.parse("2026-12-08T03:00:00.000Z");
const at = (s) => new Date(NIGHT + s * 1000).toISOString();
const ev = (source, payload, s) => normalize(source, { ...payload, ts: at(s), utcTime: at(s), ...(payload.after ? { after: { ...payload.after, start_time: (NIGHT + s * 1000) / 1000 } } : {}) }, DEMO_DEVICES);

test("adaptadores: cada fuente produce el mismo formato", () => {
  const e = ev("access", { kind: "forced", doorId: "door-dock" }, 0);
  assert.equal(e.type, "door_forced");
  assert.equal(e.zoneId, "dock");
  assert.equal(e.severity, EVENT_TYPES.door_forced.severity);
  const f = ev("frigate", { type: "new", after: { id: "c1", camera: "cam-dock", label: "person", top_score: 0.91 } }, 1);
  assert.equal(f.type, "person_detected");
  assert.equal(f.confidence, 0.91);
  assert.equal(f.ts, at(1));
  assert.deepEqual(f.media, { clipId: "c1", zones: [] });
});

test("adaptadores: ignora lo que no interesa y rechaza lo inválido", () => {
  assert.equal(fromFrigate({ type: "update", after: { camera: "cam-dock", label: "person" } }, DEMO_DEVICES), null);
  assert.equal(fromFrigate({ type: "new", after: { camera: "cam-dock", label: "dog" } }, DEMO_DEVICES), null);
  assert.equal(fromOnvif({ topic: "tns1:RuleEngine/CellMotionDetector/Motion", deviceId: "cam-office", data: { IsMotion: "false" } }, DEMO_DEVICES), null);
  assert.equal(fromRobot({ robotId: "robot-1", kind: "battery", battery: 0.6 }, DEMO_DEVICES), null);
  assert.equal(fromRobot({ robotId: "robot-1", kind: "battery", battery: 0.1 }, DEMO_DEVICES).type, "robot_low_battery");
  assert.throws(() => normalize("fax", {}, DEMO_DEVICES), AdapterError);
  assert.throws(() => normalize("access", { kind: "explota", doorId: "x" }, DEMO_DEVICES), AdapterError);
  assert.throws(() => normalize("access", { kind: "forced" }, DEMO_DEVICES), AdapterError);
  assert.throws(() => normalize("sensor", { kind: "glass", sensorId: "s", ts: "no es fecha" }, DEMO_DEVICES), AdapterError);
});

test("horario: zona restringida abierta o cerrada según la hora de PR", () => {
  const office = DEMO_SITE.zones.office;
  assert.equal(isOpen(office, "2026-12-07T14:00:00.000Z", "America/Puerto_Rico"), true); // lunes 10 a. m.
  assert.equal(isOpen(office, at(0), "America/Puerto_Rico"), false); // lunes 11 p. m.
  assert.equal(isOpen(office, "2026-12-06T14:00:00.000Z", "America/Puerto_Rico"), false); // domingo
  assert.equal(isOpen(DEMO_SITE.zones.servers, "2026-12-07T14:00:00.000Z"), false); // sin horario
});

test("correlación: puerta forzada + persona en la misma zona = intrusión confirmada P1", () => {
  const cc = createCommandCenter(DEMO_SITE);
  const a = cc.ingest(ev("access", { kind: "forced", doorId: "door-dock" }, 0));
  assert.equal(a.action, "created");
  assert.equal(a.incident.priority, "P2");
  const b = cc.ingest(ev("frigate", { type: "new", after: { id: "c", camera: "cam-dock", label: "person", top_score: 0.9 } }, 30));
  assert.equal(b.action, "escalated");
  assert.equal(b.incident.id, a.incident.id);
  assert.equal(b.incident.priority, "P1");
  assert.equal(b.incident.title, "Intrusión confirmada");
  assert.equal(b.incident.eventIds.length, 2);
  // el plazo de reconocimiento se acorta a 60 s desde la escalada
  assert.equal(b.incident.ackDueAt, at(90));
});

test("correlación: persona sin entrada forzada, fuera de horario en zona restringida = P2", () => {
  const cc = createCommandCenter(DEMO_SITE);
  const r = cc.ingest(ev("frigate", { type: "new", after: { id: "c", camera: "cam-office", label: "person", top_score: 0.8 } }, 0));
  assert.equal(r.incident.priority, "P2");
  assert.equal(r.incident.ruleId, "after_hours_person");
  // en la recepción (no restringida) solo queda registrado
  const r2 = cc.ingest(ev("frigate", { type: "new", after: { id: "d", camera: "cam-lobby", label: "person" } }, 5));
  assert.equal(r2.action, "logged");
});

test("correlación: eventos fuera de la ventana no se combinan", () => {
  const cc = createCommandCenter(DEMO_SITE, { windowSeconds: 120 });
  const first = cc.ingest(ev("access", { kind: "forced", doorId: "door-dock" }, 0));
  cc.transition(first.incident.id, "false_alarm", { at: at(10), reason: "Prueba del técnico" });
  const later = cc.ingest(ev("frigate", { type: "new", after: { id: "c", camera: "cam-dock", label: "person" } }, 300));
  assert.notEqual(later.incident.ruleId, "intrusion_confirmed");
});

test("duplicados: el mismo evento del mismo equipo en menos de 60 s no se cuenta dos veces", () => {
  const cc = createCommandCenter(DEMO_SITE);
  cc.ingest(ev("onvif", { topic: "tns1:RuleEngine/CellMotionDetector/Motion", deviceId: "cam-lobby", data: { IsMotion: "true" } }, 0));
  const d = cc.ingest(ev("onvif", { topic: "tns1:RuleEngine/CellMotionDetector/Motion", deviceId: "cam-lobby", data: { IsMotion: "true" } }, 20));
  assert.equal(d.action, "duplicate");
  assert.equal(cc.state.events.length, 1);
});

test("tres accesos denegados seguidos en la misma puerta abren incidente P3", () => {
  const cc = createCommandCenter(DEMO_SITE);
  assert.equal(cc.ingest(ev("access", { kind: "denied", doorId: "door-servers" }, 0)).action, "logged");
  assert.equal(cc.ingest(ev("access", { kind: "denied", doorId: "door-servers" }, 5)).action, "logged");
  const r = cc.ingest(ev("access", { kind: "denied", doorId: "door-servers" }, 10));
  assert.equal(r.action, "created");
  assert.equal(r.incident.priority, "P3");
  assert.equal(r.incident.eventIds.length, 3);
});

test("ciclo de vida: transiciones válidas, cierre exige nota, despacho exige recurso", () => {
  const cc = createCommandCenter(DEMO_SITE);
  const { incident } = cc.ingest(ev("sensor", { kind: "panic", sensorId: "cp-lobby" }, 0));
  assert.equal(incident.priority, "P1");
  assert.throws(() => cc.transition(incident.id, "resolved", { at: at(5), reason: "x" }), IncidentError);
  cc.transition(incident.id, "acknowledged", { at: at(20) });
  assert.throws(() => cc.transition(incident.id, "dispatched", { at: at(25) }), /a quién/);
  cc.transition(incident.id, "dispatched", { at: at(30), assignee: { id: "g-1", name: "Guardia Rivera (demo)" } });
  cc.transition(incident.id, "on_scene", { at: at(90) });
  assert.throws(() => cc.transition(incident.id, "resolved", { at: at(100) }), /nota/);
  cc.transition(incident.id, "resolved", { at: at(120), reason: "Cliente activó el pánico por error, verificado en persona" });
  assert.equal(incident.status, "resolved");
  assert.equal(incident.timeline.length, 5);
  assert.throws(() => cc.transition(incident.id, "open"), IncidentError);
  assert.throws(() => cc.transition("INC-9999", "acknowledged"), IncidentError);
});

test("SLA: lista los incidentes sin reconocer a tiempo y la cola va por prioridad", () => {
  const cc = createCommandCenter(DEMO_SITE);
  const low = cc.ingest(ev("sensor", { kind: "offline", sensorId: "smoke-warehouse" }, 0)).incident;
  const high = cc.ingest(ev("access", { kind: "forced", doorId: "door-servers" }, 10)).incident;
  assert.deepEqual(cc.queue().map((i) => i.id), [high.id, low.id]);
  assert.deepEqual(cc.overdue(at(100)).map((i) => i.id), []);
  assert.deepEqual(cc.overdue(at(200)).map((i) => i.id), [high.id]);
});

test("despacho: el recurso más cercano, sin robots con poca batería, guardia primero en P1", () => {
  const zone = DEMO_SITE.zones.dock;
  const robot = { id: "r1", name: "Centinela", kind: "robot", status: "patrolling", battery: 0.8, x: 175, y: 20, speed: 1 };
  const weak = { id: "r2", name: "Débil", kind: "robot", status: "idle", battery: 0.1, x: 180, y: 15, speed: 1 };
  const busy = { ...DEMO_GUARDS[1], status: "busy" };
  const p2 = recommendDispatch({ priority: "P2" }, zone, [robot, weak, DEMO_GUARDS[0], busy]);
  assert.deepEqual(p2.map((o) => o.assetId), ["r1", "g-1"]);
  const p1 = recommendDispatch({ priority: "P1" }, zone, [robot, { ...DEMO_GUARDS[1] }]);
  assert.equal(p1[0].assetId, "g-2");
  assert.deepEqual(recommendDispatch({ priority: "P2" }, undefined, [robot]), []);
});

test("rondas: detecta puntos no marcados con tolerancia", () => {
  const scans = [{ checkpointId: "cp-lobby", ts: "2026-12-07T03:30:00.000Z" }, { checkpointId: "cp-dock", ts: "2026-12-07T02:10:00.000Z" }];
  const missed = missedCheckpoints(DEMO_TOUR, scans, "2026-12-07T04:00:00.000Z");
  assert.deepEqual(missed.map((m) => [m.checkpointId, m.lateByMinutes]), [["cp-dock", 50]]);
  const later = missedCheckpoints(DEMO_TOUR, scans, "2026-12-07T04:30:00.000Z");
  assert.deepEqual(later.map((m) => m.checkpointId), ["cp-dock", "cp-servers"]);
});

test("robot: patrulla, gasta batería, vuelve a la base y carga", () => {
  const r = createRobot({ id: "robot-1", name: "Centinela 1", dock: { x: 100, y: 110 }, speed: 2, battery: 0.6, drainPerMeter: 0.001 });
  assignMission(r, { id: "m1", waypoints: PATROL_ROUTE, loop: true });
  assert.equal(r.status, "patrolling");
  let msgs = [];
  for (let s = 0; s < 2000 && r.status !== "charging"; s++) msgs.push(...tick(r, 1, at(s)));
  assert.equal(r.status, "charging");
  assert.deepEqual([r.x, r.y], [100, 110]);
  const low = msgs.find((m) => m.kind === "battery");
  assert.ok(low && low.battery < 0.2, "avisó batería baja");
  assert.equal(normalize("robot", low, DEMO_DEVICES).type, "robot_low_battery");
  for (let s = 0; s < 2000 && r.status === "charging"; s++) tick(r, 1, at(s));
  assert.equal(r.status, "idle");
  assert.equal(r.battery, 1);
});

test("robot: rechaza misiones imposibles y responde a un incidente", () => {
  const r = createRobot({ id: "robot-1", name: "C1", dock: { x: 0, y: 0 }, battery: 0.16 });
  assert.throws(() => assignMission(r, { id: "x", waypoints: [] }), MissionError);
  assert.throws(() => assignMission(r, { id: "x", waypoints: [{ x: "a", y: 1 }] }), MissionError);
  assert.throws(() => assignMission(r, { id: "x", waypoints: [{ x: 500, y: 0 }] }), /Batería insuficiente/);
  r.battery = 0.9;
  respondTo(r, DEMO_SITE.zones.dock, "INC-0001");
  assert.equal(r.status, "responding");
  for (let s = 0; s < 400 && r.status === "responding"; s++) tick(r, 1, at(s));
  assert.equal(r.status, "on_scene");
  assert.deepEqual([r.x, r.y], [DEMO_SITE.zones.dock.x, DEMO_SITE.zones.dock.y]);
});

test("Axira: mensaje al operador con pasos, al cliente sin datos técnicos", () => {
  const cc = createCommandCenter(DEMO_SITE);
  cc.ingest(ev("access", { kind: "forced", doorId: "door-dock" }, 0));
  const { incident } = cc.ingest(ev("frigate", { type: "new", after: { id: "c", camera: "cam-dock", label: "person" } }, 10));
  const op = axiraIncidentMessage(incident);
  assert.match(op, /^P1 · Intrusión confirmada en Muelle de carga \(11:00/);
  assert.match(op, /1\. Verificar por video en vivo/);
  const client = axiraIncidentMessage(incident, { audience: "cliente" });
  assert.match(client, /Axira de AxiomAI Security/);
  assert.doesNotMatch(client, /door-dock|cam-dock|P1/);
});

test("demo completa: el guion produce los incidentes esperados y el reporte de turno", () => {
  const cc = createCommandCenter(DEMO_SITE);
  const results = DEMO_SCRIPT.map(([s, source, payload]) => cc.ingest(ev(source, payload, s)));
  assert.deepEqual(results.map((r) => r.action), ["logged", "logged", "logged", "created", "created", "escalated", "created", "attached"]);
  assert.deepEqual(cc.state.incidents.map((i) => `${i.priority} ${i.title}`), ["P3 Intentos de acceso repetidos", "P1 Intrusión confirmada", "P3 Movimiento fuera de horario"]);
  cc.transition("INC-0002", "acknowledged", { at: at(70) });
  const report = shiftReport(cc, { from: at(0), to: at(3600) });
  assert.match(report, /Eventos recibidos: 8/);
  assert.match(report, /Incidentes: 3 \(P1: 1, P2: 0\)/);
  assert.match(report, /Tiempo promedio de reconocimiento: 30 s/);
});

test("robot móvil: el evento queda en la zona donde está el robot, no en la de su registro", () => {
  const r = createRobot({ id: "robot-1", name: "C1", dock: { x: 30, y: 20 } }); // está en Servidores
  assert.equal(zoneAt(DEMO_SITE, r.x, r.y), "servers");
  assert.equal(zoneAt(DEMO_SITE, 0, 0), null);
  const det = simulatedDetection(r, { person: true, ts: at(0), zoneId: zoneAt(DEMO_SITE, r.x, r.y) });
  const e = normalize("robot", det, DEMO_DEVICES);
  assert.equal(e.zoneId, "servers");
  assert.equal(normalize("robot", { ...det, zoneId: undefined }, DEMO_DEVICES).zoneId, "warehouse");
  // y se suma al incidente abierto en esa zona
  const cc = createCommandCenter(DEMO_SITE);
  const first = cc.ingest(ev("access", { kind: "forced", doorId: "door-servers" }, 0));
  const second = cc.ingest(e);
  assert.equal(second.incident.id, first.incident.id);
  assert.equal(second.incident.priority, "P1");
});
