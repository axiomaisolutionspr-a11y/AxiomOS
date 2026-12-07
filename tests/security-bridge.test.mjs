// Puente local: recibe el aviso de la cámara por HTTP local y lo manda firmado al CRM.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createBridge, loadConfig } from "../tools/security-bridge/bridge.mjs";
import { verifyBridge } from "../app/lib/security/bridge-auth.mjs";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SECRET = "b".repeat(40), TOKEN = "t".repeat(20);
const cfg = { axiomosUrl: "https://www.axiomaisolutions.org", siteId: "site-1", cameras: { entrada: { deviceId: "cam-1", type: "person_detected" } } };

async function withBridge(fn) {
  const sent = [];
  let clock = 1_800_000_000_000;
  const fetchImpl = async (url, init) => { sent.push({ url, init }); return new Response(JSON.stringify({ ok: true, action: "created", incidentId: "INC-1", priority: "P2" }), { status: 200 }); };
  const bridge = createBridge(cfg, { secret: SECRET, localToken: TOKEN, fetchImpl, now: () => clock, log: () => {} });
  const server = createServer((req, res) => { bridge.handle(req, res); });
  await new Promise(r => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn({ base, sent, tick: (ms) => { clock += ms; } }); } finally { server.close(); }
}
const wait = () => new Promise(r => setTimeout(r, 50));

test("aviso de la cámara → evento firmado que el CRM acepta", async () => withBridge(async ({ base, sent }) => {
  const r = await fetch(`${base}/camara/entrada?k=${TOKEN}`, { method: "POST", body: JSON.stringify({ alarm: "motion" }) });
  assert.equal(r.status, 202); await wait();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, "https://www.axiomaisolutions.org/api/seguridad/eventos");
  const h = sent[0].init.headers;
  assert.equal(verifyBridge({ rawBody: sent[0].init.body, signature: h["x-axiomai-signature"], timestamp: h["x-axiomai-timestamp"], secret: SECRET, nowSeconds: Number(h["x-axiomai-timestamp"]) }), true);
  const body = JSON.parse(sent[0].init.body);
  assert.deepEqual([body.siteId, body.deviceId, body.type], ["site-1", "cam-1", "person_detected"]);
}));

test("sin token local, cámara desconocida o avisos repetidos no pasan", async () => withBridge(async ({ base, sent, tick }) => {
  assert.equal((await fetch(`${base}/camara/entrada?k=malo`, { method: "POST", body: "x" })).status, 401);
  assert.equal((await fetch(`${base}/camara/entrada`, { method: "POST", body: "x" })).status, 401);
  assert.equal((await fetch(`${base}/camara/otra?k=${TOKEN}`, { method: "POST", body: "x" })).status, 404);
  await fetch(`${base}/camara/entrada?k=${TOKEN}`, { method: "POST", body: "1" });
  await fetch(`${base}/camara/entrada?k=${TOKEN}`, { method: "POST", body: "2" });
  await wait(); assert.equal(sent.length, 1, "el segundo aviso seguido se ignora");
  tick(6000);
  await fetch(`${base}/camara/entrada?k=${TOKEN}`, { method: "POST", body: "3" });
  await wait(); assert.equal(sent.length, 2);
  assert.equal((await fetch(`${base}/salud`)).status, 200);
}));

test("la configuración rechaza http, contraseñas y secretos cortos", () => {
  const dir = mkdtempSync(join(tmpdir(), "bridge-"));
  const write = (c) => { const p = join(dir, "c.json"); writeFileSync(p, JSON.stringify(c)); return p; };
  assert.throws(() => loadConfig(write({ ...cfg, axiomosUrl: "http://x" })), /https/);
  assert.throws(() => loadConfig(write({ ...cfg, cameras: { e: { deviceId: "cam-1", url: "rtsp://admin:123@10.0.0.2" } } })), /contraseñas/);
  assert.ok(loadConfig(write(cfg)));
  assert.throws(() => createBridge(cfg, { secret: "corto", localToken: TOKEN }), /muy corto/);
});
