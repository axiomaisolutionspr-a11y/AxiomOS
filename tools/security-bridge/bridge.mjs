#!/usr/bin/env node
// Puente local de AxiomAI Security.
// Corre en una computadora o Raspberry Pi en la MISMA red que las cámaras. Recibe los avisos de las
// cámaras (webhook HTTP en la red local) y los manda firmados al CRM por HTTPS.
// Sin dependencias: solo Node 18 o más nuevo.
//
// Uso:
//   SECURITY_BRIDGE_SECRET=... BRIDGE_LOCAL_TOKEN=... node bridge.mjs            → escucha avisos
//   SECURITY_BRIDGE_SECRET=... node bridge.mjs probar <nombre-de-cámara>          → manda un evento de prueba
//
// Las contraseñas de las cámaras NUNCA pasan por aquí ni por el CRM.

import { createServer } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const EVENT_TYPES = new Set(["person_detected", "vehicle_detected", "motion", "door_forced", "glass_break", "smoke", "panic", "tamper", "device_offline"]);

export function sign(secret, timestamp, rawBody) {
  return "v1=" + createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
}

function sameToken(a, b) {
  const x = Buffer.from(String(a ?? "")), y = Buffer.from(String(b ?? ""));
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

export function loadConfig(path) {
  const cfg = JSON.parse(readFileSync(path, "utf8"));
  if (!/^https:\/\//.test(cfg.axiomosUrl || "")) throw new Error("axiomosUrl debe empezar con https://");
  if (!cfg.siteId) throw new Error("Falta siteId (lo da la pantalla de Seguridad del CRM)");
  for (const [name, d] of Object.entries({ ...(cfg.cameras || {}), ...(cfg.sensors || {}) })) {
    if (!d.deviceId) throw new Error(`Falta deviceId para ${name}`);
    if (d.type && !EVENT_TYPES.has(d.type)) throw new Error(`Tipo de evento inválido para ${name}: ${d.type}`);
    if (/:[^/@\s]+@|pass(word)?|clave/i.test(JSON.stringify(d))) throw new Error(`No pongas usuarios ni contraseñas en la configuración (${name})`);
  }
  return cfg;
}

/** Crea el puente. `fetchImpl` y `now` se pueden reemplazar en pruebas. */
export function createBridge(cfg, { secret, localToken, fetchImpl = fetch, now = () => Date.now(), log = console.log, minGapMs = 5000 } = {}) {
  if (!secret || secret.length < 24) throw new Error("SECURITY_BRIDGE_SECRET falta o es muy corto (mínimo 24 caracteres)");
  const last = new Map();
  const url = cfg.axiomosUrl.replace(/\/$/, "") + "/api/seguridad/eventos";

  async function forward(device, name, raw) {
    const body = JSON.stringify({ siteId: cfg.siteId, deviceId: device.deviceId, type: device.type || "person_detected", ts: new Date(now()).toISOString(), source: "vendor", raw: { from: name, body: raw } });
    for (let attempt = 1; attempt <= 3; attempt++) {
      const ts = String(Math.floor(now() / 1000));
      try {
        const res = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json", "x-axiomai-timestamp": ts, "x-axiomai-signature": sign(secret, ts, body) }, body, redirect: "error" });
        const data = await res.json().catch(() => ({}));
        if (res.ok) { log(`→ CRM: ${name} ${device.type || "person_detected"} · ${data.action}${data.incidentId ? ` · ${data.priority} ${data.incidentId}` : ""}`); return { ok: true, data }; }
        log(`✗ CRM respondió ${res.status}: ${data.error || ""}`);
        if (res.status < 500) return { ok: false, status: res.status, data };
      } catch (e) { log(`✗ No se pudo llegar al CRM (intento ${attempt}): ${e.message}`); }
      await new Promise(r => setTimeout(r, 500 * attempt));
    }
    return { ok: false };
  }

  async function handle(req, res) {
    const u = new URL(req.url, "http://bridge.local");
    if (req.method === "GET" && u.pathname === "/salud") { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ ok: true, siteId: cfg.siteId })); }
    const m = /^\/(camara|sensor)\/([\w-]{1,40})$/.exec(u.pathname);
    if (req.method !== "POST" || !m) { res.writeHead(404); return res.end(); }
    if (!sameToken(u.searchParams.get("k"), localToken)) { res.writeHead(401); return res.end(); }
    const device = (m[1] === "camara" ? cfg.cameras : cfg.sensors)?.[m[2]];
    if (!device) { res.writeHead(404); return res.end("equipo no configurado"); }
    let raw = "";
    for await (const chunk of req) { raw += chunk; if (raw.length > 8192) { res.writeHead(413); return res.end(); } }
    res.writeHead(202); res.end("ok"); // la cámara no espera al CRM
    const key = m[2];
    if (now() - (last.get(key) ?? 0) < minGapMs) return; // las cámaras repiten el aviso varias veces seguidas
    last.set(key, now());
    await forward(device, key, raw.slice(0, 750));
  }

  return { handle, forward, url };
}

async function main() {
  const [cmd, name] = process.argv.slice(2);
  const cfg = loadConfig(process.env.BRIDGE_CONFIG || new URL("./bridge.config.json", import.meta.url).pathname);
  const bridge = createBridge(cfg, { secret: process.env.SECURITY_BRIDGE_SECRET, localToken: process.env.BRIDGE_LOCAL_TOKEN });
  if (cmd === "probar") {
    const device = cfg.cameras?.[name] || cfg.sensors?.[name];
    if (!device) throw new Error(`No existe "${name}" en la configuración`);
    const r = await bridge.forward(device, name, "prueba manual");
    process.exit(r.ok ? 0 : 1);
  }
  if (!process.env.BRIDGE_LOCAL_TOKEN || process.env.BRIDGE_LOCAL_TOKEN.length < 16) throw new Error("BRIDGE_LOCAL_TOKEN falta o es muy corto (mínimo 16 caracteres)");
  const port = Number(cfg.listenPort || 8787);
  createServer((req, res) => { bridge.handle(req, res).catch(e => { console.error(e); try { res.writeHead(500); res.end(); } catch { /* ya respondió */ } }); })
    .listen(port, () => console.log(`Puente AxiomAI Security escuchando en el puerto ${port} → ${bridge.url}`));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch(e => { console.error("Error:", e.message); process.exit(1); });
