// Demo real de seguridad: firma del puente, alertas SMS y guardado en Postgres (PGlite, sin Neon ni Telnyx reales).
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { signBridge, verifyBridge } from "../app/lib/security/bridge-auth.mjs";
import { alertsReady, alertText, normalizePhone, sendTelnyxSms } from "../app/lib/security/alerts.mjs";
import { addSiteDevice, addSiteZone, createSite, ingestRealEvent, securityOverview, securitySchemaReady, setSiteAlarmMode, transitionIncident } from "../app/lib/security/store.mjs";

const base = await readFile(new URL("../database/migrations/20261207_security_command_center.sql", import.meta.url), "utf8");
const extra = await readFile(new URL("../database/migrations/20261208_security_real_demo.sql", import.meta.url), "utf8");
const SECRET = "s".repeat(32);
const PROD = { SECURITY_ALERTS_ENABLED: "true", VERCEL_ENV: "production", TELNYX_API_KEY: "KEY_fake", SECURITY_TELNYX_FROM: "+17875550100" };

async function setup() {
  const db = new PGlite();
  await db.exec(base); await db.exec(extra); await db.exec(extra); // se puede aplicar dos veces
  const q = async (text, params = []) => (await db.query(text, params)).rows;
  const siteId = await createSite(q, { name: "Farmacia Demo", alertPhones: ["787-555-0123"] });
  const entrada = await addSiteZone(q, siteId, { name: "Entrada", restricted: false });
  const cam = await addSiteDevice(q, siteId, { name: "Cámara entrada", zoneId: entrada, kind: "camera", vendor: "Reolink" });
  const door = await addSiteDevice(q, siteId, { name: "Puerta principal", zoneId: entrada, kind: "door" });
  const panic = await addSiteDevice(q, siteId, { name: "Pánico caja", zoneId: entrada, kind: "sensor", sensorType: "panic" });
  return { db, q, siteId, cam, door, panic };
}
function fakeTelnyx() {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, body: JSON.parse(init.body), auth: init.headers.Authorization }); return new Response(JSON.stringify({ data: { id: `msg-${calls.length}` } }), { status: 200 }); };
  return { calls, fetchImpl };
}
const NOW = new Date("2026-12-08T03:00:00Z");
const at = (s) => new Date(NOW.getTime() + s * 1000);

test("firma del puente: válida, alterada, vieja o sin secreto", () => {
  const ts = String(Math.floor(NOW.getTime() / 1000));
  const body = '{"a":1}';
  const sig = signBridge(SECRET, ts, body);
  assert.equal(verifyBridge({ rawBody: body, signature: sig, timestamp: ts, secret: SECRET, nowSeconds: Number(ts) }), true);
  assert.equal(verifyBridge({ rawBody: body + " ", signature: sig, timestamp: ts, secret: SECRET, nowSeconds: Number(ts) }), false);
  assert.equal(verifyBridge({ rawBody: body, signature: sig, timestamp: ts, secret: SECRET, nowSeconds: Number(ts) + 301 }), false);
  assert.equal(verifyBridge({ rawBody: body, signature: sig, timestamp: ts, secret: "", nowSeconds: Number(ts) }), false);
  assert.equal(verifyBridge({ rawBody: body, signature: sig, timestamp: ts, secret: "corto", nowSeconds: Number(ts) }), false);
});

test("alertas: teléfonos, falla cerrado y Preview nunca envía", async () => {
  assert.equal(normalizePhone("(787) 555-0123"), "+17875550123");
  assert.equal(normalizePhone("1-787-555-0123"), "+17875550123");
  assert.equal(normalizePhone("555-0123"), null);
  assert.equal(alertsReady({}).ok, false);
  assert.equal(alertsReady({ ...PROD, VERCEL_ENV: "preview" }).ok, false);
  assert.equal(alertsReady({ ...PROD, SECURITY_TELNYX_FROM: "" }).ok, false);
  assert.equal(alertsReady(PROD).ok, true);
  const t = fakeTelnyx();
  assert.equal((await sendTelnyxSms({ to: "+17875550123", text: "x", env: { ...PROD, VERCEL_ENV: "preview" }, fetchImpl: t.fetchImpl })).sent, false);
  assert.equal(t.calls.length, 0);
  const txt = alertText({ priority: "P1", title: "Intrusión confirmada", zoneName: "Entrada", openedAt: NOW.toISOString() }, "Farmacia Demo");
  assert.match(txt, /^AxiomAI Security: P1 Intrusion confirmada en Entrada \(Farmacia Demo\)/);
});

test("la pantalla sabe si la migración está aplicada", async () => {
  const db = new PGlite(); const q = async (t, p = []) => (await db.query(t, p)).rows;
  assert.equal(await securitySchemaReady(q), false);
  await db.exec(base); await db.exec(extra);
  assert.equal(await securitySchemaReady(q), true);
});

test("demo real: desarmada solo anota; armada abre incidente, la cámara lo sube a P1 y se manda UN SMS por prioridad", async () => {
  const { q, siteId, cam, door } = await setup();
  const t = fakeTelnyx();
  const opts = (s) => ({ env: PROD, fetchImpl: t.fetchImpl, now: at(s) });
  const r0 = await ingestRealEvent(q, { siteId, deviceId: door, type: "door_forced", ts: at(0) }, opts(0));
  assert.equal(r0.action, "logged"); assert.equal(t.calls.length, 0);

  await setSiteAlarmMode(q, siteId, "away");
  const r1 = await ingestRealEvent(q, { siteId, deviceId: door, type: "door_forced", ts: at(100) }, opts(100));
  assert.equal(r1.action, "created"); assert.equal(r1.incident.priority, "P2"); assert.equal(r1.incident.title, "Alarma de robo");
  assert.deepEqual(r1.alerts.map(a => a.status), ["sent"]);
  assert.equal(t.calls[0].body.to, "+17875550123"); assert.equal(t.calls[0].body.from, "+17875550100");

  // Repetido dentro de 60 s: duplicado, no se guarda ni se alerta.
  assert.equal((await ingestRealEvent(q, { siteId, deviceId: door, type: "door_forced", ts: at(110) }, opts(110))).action, "duplicate");

  const r2 = await ingestRealEvent(q, { siteId, deviceId: cam, type: "person_detected", confidence: 0.91, ts: at(120) }, opts(120));
  assert.equal(r2.action, "escalated"); assert.equal(r2.incident.priority, "P1"); assert.equal(r2.incident.id, r1.incident.id);
  assert.equal(t.calls.length, 2, "un SMS para P2 y otro para P1");

  // Otro evento en el mismo incidente ya en P1: se adjunta sin SMS nuevo.
  const r3 = await ingestRealEvent(q, { siteId, deviceId: cam, type: "person_detected", ts: at(200) }, opts(200));
  assert.equal(r3.action, "attached"); assert.equal(t.calls.length, 2);

  const ov = await securityOverview(q);
  assert.equal(ov.incidents.length, 1); assert.equal(ov.incidents[0].priority, "P1");
  assert.equal(ov.alerts.length, 2); assert.equal(ov.events.length, 4);
  assert.equal(ov.devices.find(d => d.id === cam).status, "online");

  await assert.rejects(transitionIncident(q, r1.incident.id, "resolved", { reason: " " }), /nota/);
  await transitionIncident(q, r1.incident.id, "acknowledged", { by: "Rolando" });
  await transitionIncident(q, r1.incident.id, "false_alarm", { by: "Rolando", reason: "Prueba del demo" });
  const [closed] = await q(`SELECT status, close_reason FROM axiomos_security.incidents WHERE id = $1`, [r1.incident.id]);
  assert.deepEqual(closed, { status: "false_alarm", close_reason: "Prueba del demo" });
});

test("pánico siempre es P1 aunque esté desarmada; equipo o sitio desconocido se rechaza", async () => {
  const { q, siteId, panic } = await setup();
  const t = fakeTelnyx();
  const r = await ingestRealEvent(q, { siteId, deviceId: panic, type: "panic", ts: at(0) }, { env: PROD, fetchImpl: t.fetchImpl, now: at(0) });
  assert.equal(r.incident.priority, "P1"); assert.equal(t.calls.length, 1);
  await assert.rejects(ingestRealEvent(q, { siteId, deviceId: "cam-x", type: "person_detected" }, { now: at(1) }), /no registrado/);
  await assert.rejects(ingestRealEvent(q, { siteId: "nope", deviceId: panic, type: "panic" }, { now: at(1) }), /Sitio/);
  await assert.rejects(ingestRealEvent(q, { siteId, deviceId: panic, type: "explosion" }, { now: at(1) }), /Tipo/);
  await assert.rejects(ingestRealEvent(q, { siteId, deviceId: panic, type: "panic", ts: at(-3600) }, { now: at(1) }), /fuera de rango/);
});

test("sin alertas activas no se manda nada, pero queda anotado como omitido", async () => {
  const { q, siteId, panic } = await setup();
  const t = fakeTelnyx();
  const r = await ingestRealEvent(q, { siteId, deviceId: panic, type: "panic", ts: at(0) }, { env: {}, fetchImpl: t.fetchImpl, now: at(0) });
  assert.equal(t.calls.length, 0); assert.equal(r.alerts[0].status, "skipped");
});

test("registro: valida teléfonos, tipo de sensor y rechaza contraseñas", async () => {
  const { q, siteId } = await setup();
  await assert.rejects(createSite(q, { name: "X", alertPhones: ["123"] }), /teléfonos/);
  const z = await addSiteZone(q, siteId, { name: "Almacén" });
  await assert.rejects(addSiteDevice(q, siteId, { name: "S", zoneId: z, kind: "sensor" }), /tipo de sensor/);
  await assert.rejects(addSiteDevice(q, siteId, { name: "Cam admin:1234@10.0.0.5", zoneId: z, kind: "camera" }), /contraseñas/);
});
