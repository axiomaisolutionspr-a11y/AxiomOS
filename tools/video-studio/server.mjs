#!/usr/bin/env node
// AxiomAI Video Studio — local server: studio page + API over the AxiomAI Video Engine.
//
//   node tools/video-studio/server.mjs            → http://localhost:4317
//   PORT=4317 VIDEO_STUDIO_DATA=~/axiomai-studio ANTHROPIC_API_KEY=… (optional: AI writer)
//
// Flow: idea/script → scenes (writer) → edit → quality check → voice preview per scene → render job
// (queue, progress, retry after a crash) → watch and download the MP4.
// Modular: the engine (app/lib/video-engine + tools/video-engine) knows nothing about HTTP; providers that
// are not configured (AI writer key, GPU worker) are reported as "pendiente" and never faked.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { renderVideo } from "../video-engine/render-video.mjs";
import { normalizeSpec, FORMATS } from "../../app/lib/video-engine/spec.mjs";
import { checkQuality, DESTINATIONS } from "../../app/lib/video-engine/quality.mjs";
import { planFromScript, specFromStoryboard, storyboardInstructions, STORYBOARD_SCHEMA } from "../../app/lib/video-engine/storyboard.mjs";
import { CHARACTERS } from "../../app/lib/video-engine/characters.mjs";
import { toSpoken } from "../../app/lib/avatar-engine/spoken.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const PORT = +process.env.PORT || 4317;
const DATA = path.resolve((process.env.VIDEO_STUDIO_DATA || path.join(process.env.HOME || "/tmp", "axiomai-studio")).replace(/^~/, process.env.HOME || ""));
const UP = path.join(DATA, "uploads"), JOBS = path.join(DATA, "jobs");
for (const d of [UP, JOBS]) fs.mkdirSync(d, { recursive: true });

const MEDIA = { ".png": "image", ".jpg": "image", ".jpeg": "image", ".webp": "image", ".mp4": "video", ".mov": "video", ".webm": "video", ".mp3": "audio", ".wav": "audio", ".m4a": "audio" };
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".json": "application/json" };
const MODELS = process.env.MODELS_DIR || "/home/claude/models";

// ── what is really available (shown in the studio; nothing pretends to work) ──
function capabilities() {
  const has = (f) => fs.existsSync(path.join(MODELS, f));
  return {
    writerAI: !!process.env.ANTHROPIC_API_KEY,
    voice: fs.existsSync(path.join(process.env.HOME || "/root", ".cache/axiomai-kokoro/voices-v1.0.bin")),
    voiceClone: has("openvoice/fp16/converter.onnx"),
    neuralLips: has("musetalk/musetalkV15/unet.pth") && has("mediapipe/face_landmarker.task"),
    gpuWorker: !!process.env.AXIOM_GPU_WORKER,
    formats: Object.keys(FORMATS), destinations: Object.fromEntries(Object.entries(DESTINATIONS).map(([k, v]) => [k, v.label])),
    characters: CHARACTERS.map(({ id, name, gender, neural, clone, voice }) => ({ id, name, gender, neural: !!neural, clone: !!clone, voice })),
    voices: { es: [["ef_dora", "Dora (mujer)"], ["em_alex", "Alex (hombre)"], ["em_santa", "Santa (hombre)"]], en: [["af_heart", "Heart (woman)"], ["am_michael", "Michael (man)"], ["bf_emma", "Emma (woman, UK)"]] },
  };
}

// ── jobs: one render at a time, persisted so a crash/restart is visible and retryable ──
const jobs = new Map();
for (const f of fs.readdirSync(JOBS).filter((f) => f.endsWith(".json"))) {
  const j = JSON.parse(fs.readFileSync(path.join(JOBS, f), "utf8"));
  if (j.status === "en cola" || j.status === "generando") { j.status = "interrumpido"; j.error = "El servidor se reinició durante el render. Pulsa Reintentar."; }
  jobs.set(j.id, j);
}
const save = (j) => fs.writeFileSync(path.join(JOBS, `${j.id}.json`), JSON.stringify(j, null, 1));
let running = false;
async function pump() {
  if (running) return;
  const j = [...jobs.values()].find((x) => x.status === "en cola");
  if (!j) return;
  running = true; j.status = "generando"; j.started = Date.now(); j.progress = 0.02; save(j);
  const n = j.spec.scenes.length, steps = n * 2 + 3; let done = 0;
  const neural = j.spec.scenes.some((sc) => sc.layers?.some((l) => l.type === "talking"));
  try {
    const out = path.join(JOBS, `${j.id}.mp4`);
    const info = await renderVideo(j.spec, out, {
      base: UP, log: (m) => {
        j.log.push(m); if (j.log.length > 200) j.log.shift();
        if (/^voz escena|^escena \d|transiciones|final|mezcla/i.test(m)) { done++; j.progress = Math.min(0.97, done / steps); }
        j.stage = m; save(j);
      },
    });
    Object.assign(j, { status: "listo", progress: 1, video: `/api/jobs/${j.id}/video`, info, finished: Date.now() });
  } catch (e) {
    Object.assign(j, { status: "error", error: String(e.message || e).slice(0, 2000), finished: Date.now() });
  }
  save(j); running = false; pump();
  void neural;
}

// ── writer: AI (Claude API, when a key is configured) or the built-in rule-based writer ──
async function writeStoryboard({ text, lang = "es", format = "9:16", seconds = 30, tone, business }) {
  if (process.env.ANTHROPIC_API_KEY) {
    try {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: process.env.STUDIO_LLM || "claude-sonnet-5-5", max_tokens: 2000, system: storyboardInstructions({ lang, format, seconds, tone, business }),
          messages: [{ role: "user", content: `${text}\n\nResponde solo con JSON que cumpla este esquema: ${JSON.stringify(STORYBOARD_SCHEMA)}` }] }),
      });
      const d = await r.json();
      const t = d.content?.[0]?.text || "";
      const sb = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
      if (sb.scenes?.length) return { ...sb, writer: "ia" };
    } catch (e) { /* falls back to the built-in writer */ }
  }
  return { ...planFromScript(text), writer: "basico" };
}

// ── voice preview for one scene (Kokoro; cloned timbre when the character has one) ──
function voicePreview({ text, lang = "es", voice, character }) {
  const id = crypto.createHash("sha1").update(JSON.stringify([text, lang, voice, character])).digest("hex").slice(0, 16);
  const out = path.join(DATA, "previews", `${id}.wav`);
  if (fs.existsSync(out)) return out;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const ch = CHARACTERS.find((c) => c.id === character);
  const v = voice || ch?.voice?.[lang] || (lang === "en" ? "af_heart" : "ef_dora");
  const spoken = toSpoken(text, lang).text;
  const r = spawnSync("python3", [path.join(ROOT, "tools/avatar-voice/kokoro_tts.py"), "--voice", v, "--lang", lang, spoken, out], { encoding: "utf8" });
  if (r.status !== 0 || !fs.existsSync(out)) throw new Error("No se pudo generar la voz: " + (r.stderr || "").slice(-300));
  if (ch?.clone && capabilities().voiceClone) {
    const c = spawnSync("python3", [path.join(ROOT, "tools/avatar-voice/clone_voice.py"), out, path.join(ROOT, ch.clone), out + ".c.wav"]);
    if (c.status === 0) fs.renameSync(out + ".c.wav", out);
  }
  return out;
}

// ── http ──
const send = (res, code, body, type = "application/json") => { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }); res.end(type === "application/json" ? JSON.stringify(body) : body); };
const readBody = (req, max = 2e6) => new Promise((ok, bad) => { const c = []; let n = 0; req.on("data", (d) => { n += d.length; if (n > max) { bad(new Error("Archivo demasiado grande.")); req.destroy(); } else c.push(d); }); req.on("end", () => ok(Buffer.concat(c))); req.on("error", bad); });
function sendFile(req, res, file) {
  if (!fs.existsSync(file)) return send(res, 404, { error: "No existe." });
  const st = fs.statSync(file), type = MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
  if (m) {  // range requests: the browser can seek in the video
    const a = m[1] ? +m[1] : 0, b = m[2] ? +m[2] : st.size - 1;
    res.writeHead(206, { "content-type": type, "content-range": `bytes ${a}-${b}/${st.size}`, "accept-ranges": "bytes", "content-length": b - a + 1 });
    return fs.createReadStream(file, { start: a, end: b }).pipe(res);
  }
  res.writeHead(200, { "content-type": type, "content-length": st.size, "accept-ranges": "bytes" });
  fs.createReadStream(file).pipe(res);
}
const safeName = (n) => path.basename(String(n || "archivo")).normalize("NFKD").replace(/[^\w.\-]+/g, "_").slice(-80);

export const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  try {
    if (req.method === "GET" && (u.pathname === "/" || u.pathname === "/index.html")) return sendFile(req, res, path.join(HERE, "public/index.html"));
    if (u.pathname === "/favicon.ico") { res.writeHead(204); return res.end(); }
    if (req.method === "GET" && u.pathname === "/api/capabilities") return send(res, 200, capabilities());
    if (req.method === "POST" && u.pathname === "/api/storyboard") {
      const b = JSON.parse(await readBody(req));
      if (!String(b.text || "").trim()) return send(res, 400, { error: "Escribe una idea o pega un libreto." });
      const sb = await writeStoryboard(b);
      return send(res, 200, { storyboard: sb, spec: specFromStoryboard(sb, b.options || {}) });
    }
    if (req.method === "POST" && u.pathname === "/api/check") {
      const spec = JSON.parse(await readBody(req));
      try { return send(res, 200, checkQuality(normalizeSpec(spec))); } catch (e) { return send(res, 200, { score: 0, issues: [{ level: "error", rule: "datos", msg: e.message }] }); }
    }
    if (req.method === "POST" && u.pathname === "/api/voice") {
      const b = JSON.parse(await readBody(req));
      return send(res, 200, { url: `/api/preview/${path.basename(voicePreview(b))}` });
    }
    if (req.method === "GET" && u.pathname.startsWith("/api/preview/")) return sendFile(req, res, path.join(DATA, "previews", safeName(u.pathname.split("/").pop())));
    if (req.method === "POST" && u.pathname === "/api/upload") {
      const name = safeName(u.searchParams.get("name")), ext = path.extname(name).toLowerCase();
      if (!MEDIA[ext]) return send(res, 400, { error: "Formato no admitido. Usa PNG, JPG, WEBP, MP4, MOV, WEBM, MP3, WAV o M4A." });
      const buf = await readBody(req, 400e6);
      const file = `${Date.now().toString(36)}_${name}`;
      fs.writeFileSync(path.join(UP, file), buf);
      return send(res, 200, { src: file, url: `/media/${file}`, kind: MEDIA[ext], bytes: buf.length });
    }
    if (req.method === "GET" && u.pathname.startsWith("/media/")) return sendFile(req, res, path.join(UP, safeName(u.pathname.slice(7))));
    if (req.method === "POST" && u.pathname === "/api/render") {
      const spec = JSON.parse(await readBody(req));
      normalizeSpec(spec);  // validate now: clear errors before queueing
      const id = crypto.randomUUID().slice(0, 8);
      const j = { id, status: "en cola", progress: 0, created: Date.now(), spec, log: [] };
      jobs.set(id, j); save(j); pump();
      return send(res, 200, { id });
    }
    const jm = /^\/api\/jobs\/([\w-]+)(\/video|\/retry)?$/.exec(u.pathname);
    if (jm) {
      const j = jobs.get(jm[1]);
      if (!j) return send(res, 404, { error: "Trabajo no encontrado." });
      if (jm[2] === "/video") return sendFile(req, res, path.join(JOBS, `${j.id}.mp4`));
      if (jm[2] === "/retry" && req.method === "POST") { Object.assign(j, { status: "en cola", progress: 0, error: null, log: [] }); save(j); pump(); return send(res, 200, { id: j.id }); }
      const { spec, ...pub } = j; return send(res, 200, { ...pub, log: j.log.slice(-8) });
    }
    if (req.method === "GET" && u.pathname === "/api/jobs") return send(res, 200, [...jobs.values()].sort((a, b) => b.created - a.created).slice(0, 20).map(({ spec, log, ...p }) => ({ ...p, title: spec?.title })));
    send(res, 404, { error: "Ruta desconocida." });
  } catch (e) {
    send(res, 400, { error: String(e.message || e) });
  }
});

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  server.listen(PORT, () => { console.log(`AxiomAI Video Studio → http://localhost:${PORT}  (datos: ${DATA})`); pump(); });
}
