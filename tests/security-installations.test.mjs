import test from "node:test";
import assert from "node:assert/strict";
import {
  addCamera, addSensor, cameraEvent, containsCredentials, createInstallation, createInstallationCenter, demoInstallations,
  entryDelayExpired, InstallationError, removeDevice, sensorArmed, setAlarmMode, triggerSensor, validHost,
} from "../app/lib/security/installations.mjs";

const T0 = "2026-12-07T03:00:00.000Z";
const at = (s) => new Date(Date.parse(T0) + s * 1000).toISOString();
function farmacia() { const [a] = demoInstallations(); return { inst: a, cc: createInstallationCenter(a) }; }
const sensor = (inst, name) => inst.sensors.find((s) => s.name === name).id;
const camera = (inst, name) => inst.cameras.find((c) => c.name === name).id;

test("nunca se guardan usuarios ni contraseñas de cámaras", () => {
  assert.equal(containsCredentials("rtsp://admin:12345@192.168.1.20"), true);
  assert.equal(containsCredentials("password=abc"), true);
  assert.equal(containsCredentials("contraseña: x"), true);
  assert.equal(containsCredentials("192.168.1.20"), false);
  const inst = createInstallation({ clientName: "Cliente", zones: [{ id: "z", name: "Zona" }] });
  assert.throws(() => addCamera(inst, { name: "C", zoneId: "z", host: "admin:1234@192.168.1.5" }), InstallationError);
  assert.throws(() => addCamera(inst, { name: "C", zoneId: "z", notes: "clave: 1234" }), /contraseña/);
  assert.equal(inst.cameras.length, 0);
});

test("dirección de la cámara: IP o nombre, con puerto opcional", () => {
  for (const ok of ["192.168.1.20", "192.168.1.20:8000", "nvr-local", "cam1.ejemplo.com", ""]) assert.equal(validHost(ok), true, ok);
  for (const bad of ["300.1.1.1", "192.168.1.20:99999", "http://x/y", "a b", "1.2.3.4:80:1"]) assert.equal(validHost(bad), false, bad);
});

test("validaciones al registrar", () => {
  const inst = createInstallation({ clientName: "Cliente", zones: [{ id: "z", name: "Zona" }] });
  assert.throws(() => createInstallation({ clientName: "  " }), /nombre del cliente/);
  assert.throws(() => addCamera(inst, { name: "C", zoneId: "no-existe" }), /zona/);
  assert.throws(() => addSensor(inst, { name: "S", zoneId: "z", type: "laser" }), /tipo/);
  const c = addCamera(inst, { name: "C", zoneId: "z", kind: "raro", protocol: "raro" });
  assert.equal(c.kind, "domo"); assert.equal(c.protocol, "onvif"); assert.equal(c.connected, false);
  assert.equal(removeDevice(inst, c.id), true); assert.equal(removeDevice(inst, c.id), false);
});

test("qué sensores disparan según el modo", () => {
  const s = (type) => ({ type });
  assert.equal(sensorArmed(s("door"), "disarmed"), false);
  assert.equal(sensorArmed(s("panic"), "disarmed"), true);
  assert.equal(sensorArmed(s("smoke"), "disarmed"), true);
  assert.equal(sensorArmed(s("door"), "stay"), true);
  assert.equal(sensorArmed(s("motion"), "stay"), false);
  assert.equal(sensorArmed(s("motion"), "away"), true);
});

test("desarmada: abrir la puerta solo se anota", () => {
  const { inst, cc } = farmacia();
  const r = triggerSensor(inst, cc, sensor(inst, "Puerta principal"), { ts: T0 });
  assert.equal(r.armed, false); assert.equal(cc.queue().length, 0);
  assert.match(inst.log[0].text, /desarmada/);
});

test("armada total: puerta → alarma de robo P2 con retardo de entrada; persona en cámara → intrusión confirmada P1", () => {
  const { inst, cc } = farmacia();
  setAlarmMode(inst, "away", { by: "Central", ts: T0 });
  const r = triggerSensor(inst, cc, sensor(inst, "Puerta principal"), { ts: at(5) });
  assert.equal(r.armed, true); assert.equal(r.entryDelay, 30);
  assert.equal(r.result.incident.priority, "P2"); assert.equal(r.result.incident.title, "Alarma de robo");
  const c = cameraEvent(inst, cc, camera(inst, "Cámara entrada"), "person", { ts: at(20) });
  assert.equal(c.result.action, "escalated");
  assert.equal(cc.queue()[0].priority, "P1"); assert.equal(cc.queue()[0].title, "Intrusión confirmada");
});

test("armada presente: el movimiento interior no dispara; el pánico siempre es P1", () => {
  const { inst, cc } = farmacia();
  setAlarmMode(inst, "stay", { ts: T0 });
  assert.equal(triggerSensor(inst, cc, sensor(inst, "Movimiento almacén"), { ts: at(1) }).armed, false);
  const p = triggerSensor(inst, cc, sensor(inst, "Pánico caja"), { ts: at(2) });
  assert.equal(p.result.incident.priority, "P1"); assert.equal(p.result.incident.title, "Pánico activado");
});

test("cámara sin señal genera aviso P4 y no detecta hasta volver", () => {
  const { inst, cc } = farmacia();
  const id = camera(inst, "Cámara almacén");
  const r = cameraEvent(inst, cc, id, "offline", { ts: T0 });
  assert.equal(r.result.incident.priority, "P4");
  assert.throws(() => cameraEvent(inst, cc, id, "person", { ts: at(1) }), /sin señal/);
  cameraEvent(inst, cc, id, "online", { ts: at(2) });
  assert.equal(inst.cameras.find((c) => c.id === id).status, "online");
});

test("detección desactivada en la cámara se ignora; persona con alarma desarmada no abre incidente", () => {
  const { inst, cc } = farmacia();
  assert.ok(cameraEvent(inst, cc, camera(inst, "Cámara almacén"), "vehicle", { ts: T0 }).ignored);
  assert.equal(cameraEvent(inst, cc, camera(inst, "Cámara entrada"), "person", { ts: at(1) }).result.action, "logged");
});

test("el incidente se cierra solo con nota (mismo ciclo del Command Center)", () => {
  const { inst, cc } = farmacia();
  setAlarmMode(inst, "away", { ts: T0 });
  const inc = triggerSensor(inst, cc, sensor(inst, "Cristal vitrina"), { ts: at(1) }).result.incident;
  assert.throws(() => cc.transition(inc.id, "false_alarm", { at: at(2) }), /nota/);
  cc.transition(inc.id, "false_alarm", { at: at(3), reason: "Cliente olvidó desarmar" });
  assert.equal(cc.queue().length, 0);
});

test("retardo de entrada: si desarman a tiempo no hay alarma; si no, se dispara", () => {
  const { inst, cc } = farmacia();
  setAlarmMode(inst, "away", { ts: T0 });
  const door = sensor(inst, "Puerta principal");
  const r = triggerSensor(inst, cc, door, { ts: at(1), honorEntryDelay: true });
  assert.equal(r.pending, true); assert.equal(cc.queue().length, 0);
  setAlarmMode(inst, "disarmed", { ts: at(10) });
  assert.equal(entryDelayExpired(inst, cc, door, { ts: at(31) }).armed, false);
  assert.equal(cc.queue().length, 0);
  setAlarmMode(inst, "away", { ts: at(40) });
  triggerSensor(inst, cc, door, { ts: at(200), honorEntryDelay: true });
  const late = entryDelayExpired(inst, cc, door, { ts: at(230) });
  assert.equal(late.result.incident.title, "Alarma de robo");
  assert.ok(late.result.incident.sop[1].includes("palabra clave"));
});
