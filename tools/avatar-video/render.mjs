#!/usr/bin/env node
// AxiomAI Avatar Studio — video generator (Modalidad B). Audio + script → MP4 with lip sync.
//
//   node tools/avatar-video/render.mjs --audio voz.mp3 --script guion.txt --lang es \
//        --format both --out salida/axira_promo
//
// The same engine as the live avatar: spoken text (spoken.mjs) → alignment to the real audio
// (audio-align.mjs) → mouth weights with the renderer's smoothing → compositing of the avatar's
// real mouth photos. Frames are piped to ffmpeg (no intermediate files). Outputs:
//   <out>_horizontal.mp4 (1920×1080) and/or <out>_vertical.mp4 (1080×1920), H.264 + AAC,
//   soft subtitles from the aligned words, and <out>.json with timing data.
// Options: --engine audio|estimado|v1 (comparisons), --fps 30, --avatar public/avatars/axira,
//          --no-logo, --no-subs, --head 0..1, --start/--dur seconds (preview a segment).
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { alignAudio, audioOnlyKeys } from "../../app/lib/avatar-engine/audio-align.mjs";
import { buildKeyframes, keyframesDuration, weightsAt } from "../../app/lib/avatar-engine/phonetics.mjs";
import { toSpoken } from "../../app/lib/avatar-engine/spoken.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export function parseArgs(argv) {
  const a = { lang: "es", format: "horizontal", fps: 30, engine: "audio", avatar: path.join(ROOT, "public/avatars/axira"), logo: true, subs: true, head: null, start: 0, dur: 0, label: "" };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = argv[i + 1];
    if (k === "--audio") { a.audio = v; i++; } else if (k === "--script") { a.script = fs.existsSync(v) ? fs.readFileSync(v, "utf8") : v; i++; }
    else if (k === "--lang") { a.lang = v; i++; } else if (k === "--format") { a.format = v; i++; } else if (k === "--out") { a.out = v; i++; }
    else if (k === "--fps") { a.fps = +v; i++; } else if (k === "--engine") { a.engine = v; i++; } else if (k === "--avatar") { a.avatar = v; i++; }
    else if (k === "--head") { a.head = +v; i++; } else if (k === "--start") { a.start = +v; i++; } else if (k === "--dur") { a.dur = +v; i++; }
    else if (k === "--label") { a.label = v; i++; } else if (k === "--no-logo") a.logo = false; else if (k === "--no-subs") a.subs = false;
    else if (k === "--raw") { a.raw = v; i++; }
    else if (k === "--tts") { a.tts = v; i++; } else if (k === "--voice") { a.voice = v; i++; } else if (k === "--speed") { a.speed = +v; i++; }
  }
  return a;
}

/** Decodes any audio file to mono float32 at 16 kHz through ffmpeg. */
export function decodeAudio(file, sr = 16000) {
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", String(sr), "-f", "f32le", "-"], { maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error("ffmpeg no pudo leer el audio: " + r.stderr);
  return { x: new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.byteLength / 4), sr };
}

function decodeImage(file) {
  const probe = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file]).stdout.toString().trim().split(",").map(Number);
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 });
  return { w: probe[0], h: probe[1], px: new Uint8Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.byteLength) };
}

/** Mouth keyframes for each engine. "audio" is the new one; the others reproduce older behaviour for comparisons. */
export function keysFor(engine, { x, sr, spoken, lang, durMs }) {
  if (engine === "audio") {
    if (!spoken.trim()) return { keys: audioOnlyKeys(x, sr), words: [] };
    const r = alignAudio(x, sr, spoken, lang);
    return { keys: r.keys, words: r.words, islands: r.islands, alignMs: r.ms };
  }
  // v2 estimated clock: starts with the voice, runs at a fixed learned speed (no audio access)
  const K = buildKeyframes(spoken, lang);
  const speed = keyframesDuration(K) / Math.max(1, durMs - 500); // even assumes the final speed is known
  return { keys: K.map(k => ({ ...k, t: 250 + k.t / speed })), words: [] };
}

/** Same smoothing as PhotoVisemeRenderer (critically damped, open faster than close). */
export function weightTrack(keys, frames, fps, p = {}) {
  const P = { intensity: 0.9, maxOpen: 0.7, attackMs: 38, releaseMs: 55, ...p };
  const out = [], cur = { rest: 1 }, dt = 1000 / fps;
  for (let f = 0; f < frames; f++) {
    const tgt = { ...weightsAt(keys, f * dt) };
    if (tgt.a) { const cut = tgt.a * (1 - P.maxOpen); tgt.a -= cut; tgt.half = (tgt.half || 0) + cut; }
    let speech = 0;
    for (const k of Object.keys(tgt)) if (k !== "rest") { tgt[k] *= P.intensity; speech += tgt[k]; }
    tgt.rest = Math.max(0, 1 - speech);
    for (const k of new Set([...Object.keys(tgt), ...Object.keys(cur)])) {
      const c = cur[k] || 0, t = tgt[k] || 0, tau = t > c ? P.attackMs : P.releaseMs;
      const n = c + (t - c) * (1 - Math.exp(-dt / tau));
      if (n < 0.002 && t === 0) delete cur[k]; else cur[k] = n;
    }
    out.push({ ...cur });
  }
  return out;
}

/** Legacy v1 (production today): one mouth image per letter, 55 ms hard blend, region that includes the nose. */
async function v1Track(spoken, lang, frames, fps, durMs) {
  const { textToVisemes, timelineDuration, visemeAt } = await import(path.join(ROOT, "tools/avatar-video/legacy-v1-visemes.mjs"));
  const tl = textToVisemes(spoken, lang);
  const speed = timelineDuration(tl) / Math.max(1, durMs - 500);
  const out = [];
  let from = "rest", to = "rest", changed = 0;
  for (let f = 0; f < frames; f++) {
    const now = f * 1000 / fps, pos = (now - 250) * speed;
    const want = pos >= 0 && pos < timelineDuration(tl) ? visemeAt(tl, pos) : "rest";
    if (want !== to) { from = to; to = want; changed = now; }
    const k = Math.min(1, (now - changed) / 55);
    out.push(k < 1 ? { [from]: 1 - k, [to]: k } : { [to]: 1 });
  }
  return out;
}

class Face {
  constructor(dir, legacy) {
    this.dir = dir;
    if (legacy) {
      this.man = { w: 480, h: 576, mouthRegion: [117, 138, 156, 212], base: "base.jpg", visemes: Object.fromEntries(["rest", "mbp", "slight", "e", "i", "a", "a2", "o", "u", "f"].map(v => [v, v + ".jpg"])) };
    } else this.man = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
    this.base = decodeImage(path.join(dir, this.man.base));
    this.patch = Object.fromEntries(Object.entries(this.man.visemes).map(([k, f]) => [k, decodeImage(path.join(dir, f))]));
    const [, , rw, rh] = this.man.mouthRegion;
    for (const [k, im] of Object.entries(this.patch)) if (im.w !== rw || im.h !== rh) this.patch[k] = resize(im, rw, rh);
    this.W = this.man.w; this.H = this.man.h;
    // "live" layer (auto_avatar.py): real eyes/brows per frame + real head motion from the person's video
    if (this.man.live) { this.live = this.man.live; this.liveSheet = decodeImage(path.join(dir, this.live.eyes)); }
    this.comp = new Uint8Array(this.W * this.H * 3);
    this.out = new Uint8Array(this.W * this.H * 3);
  }

  /** Composites one frame: base photo + weighted average of mouth photos + subtle head motion. */
  frame(weights, tSec, head) {
    const { W, H } = this, c = this.comp, [rx, ry, rw, rh] = this.man.mouthRegion;
    c.set(this.base.px);
    // same rule as PhotoVisemeRenderer: only the 2 strongest shapes, sharpened (w^4), so teeth never
    // show "through" the lips (double exposure of two different mouth photos)
    const ws = Object.entries(weights).filter(([k, w]) => w > 0.004 && this.patch[k]).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([k, w]) => [k, w ** 4]);
    const sum = ws.reduce((s, [, w]) => s + w, 0) || 1;
    for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
      const o = ((ry + y) * W + rx + x) * 3, p = (y * rw + x) * 3;
      let r = 0, g = 0, b = 0;
      for (const [k, w] of ws) { const q = this.patch[k].px; r += q[p] * w; g += q[p + 1] * w; b += q[p + 2] * w; }
      c[o] = r / sum; c[o + 1] = g / sum; c[o + 2] = b / sum;
    }
    if (this.live) return this.liveFrame(tSec, 1); // poses already calm (halved + smoothed)
    if (!head) return c;
    const t = tSec + 3.7;
    const dx = head * (1.1 * Math.sin(t * 0.53) + 0.6 * Math.sin(t * 1.31));
    const dy = head * (0.8 * Math.sin(t * 0.41 + 1.2) + 0.4 * Math.sin(t * 1.07));
    const rot = head * 0.0035 * Math.sin(t * 0.37 + 0.5), z = 1.012;
    const cs = Math.cos(-rot) / z, sn = Math.sin(-rot) / z, o = this.out, cx = W / 2, cy = H / 2;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const ux = x - cx - dx, uy = y - cy - dy;
      const sx = cs * ux - sn * uy + cx, sy = sn * ux + cs * uy + cy;
      const x0 = Math.max(0, Math.min(W - 2, Math.floor(sx))), y0 = Math.max(0, Math.min(H - 2, Math.floor(sy)));
      const fx = Math.min(1, Math.max(0, sx - x0)), fy = Math.min(1, Math.max(0, sy - y0));
      const i00 = (y0 * W + x0) * 3, i10 = i00 + 3, i01 = i00 + W * 3, i11 = i01 + 3, d = (y * W + x) * 3;
      for (let ch = 0; ch < 3; ch++) o[d + ch] = (c[i00 + ch] * (1 - fx) + c[i10 + ch] * fx) * (1 - fy) + (c[i01 + ch] * (1 - fx) + c[i11 + ch] * fx) * fy;
    }
    return o;
  }
}

/**
 * Live frame: paste the person's real eyes/brows for this moment (ping-pong over the recording so it never
 * jumps), then move the whole picture with their real head pose (smoothed affine; head scales the motion).
 */
Face.prototype.liveFrame = function (tSec, head = 1) {
  const { W, H } = this, c = this.comp, L = this.live, S = this.liveSheet;
  const n = L.n, k0 = Math.floor(tSec * L.fps) % (2 * n - 2 || 1), k = k0 < n ? k0 : 2 * n - 2 - k0;
  const [ex, ey, ew, eh] = L.region, col = k % L.cols, row = Math.floor(k / L.cols);
  for (let y = 0; y < eh; y++) {
    const s0 = ((row * eh + y) * S.w + col * ew) * 3, d0 = ((ey + y) * W + ex) * 3;
    c.set(S.px.subarray(s0, s0 + ew * 3), d0);
  }
  const p = L.poses[k], h = head ?? 1;
  const a0 = 1 + h * (p[0] - 1), a1 = h * p[1], a2 = h * p[2] + (1 - h) * 0, b0 = h * p[3], b1 = 1 + h * (p[4] - 1), b2 = h * p[5];
  const o = this.out;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = a0 * x + a1 * y + a2, sy = b0 * x + b1 * y + b2;
    const x0 = Math.max(0, Math.min(W - 2, Math.floor(sx))), y0 = Math.max(0, Math.min(H - 2, Math.floor(sy)));
    const fx = Math.min(1, Math.max(0, sx - x0)), fy = Math.min(1, Math.max(0, sy - y0));
    const i00 = (y0 * W + x0) * 3, i10 = i00 + 3, i01 = i00 + W * 3, i11 = i01 + 3, d = (y * W + x) * 3;
    for (let ch = 0; ch < 3; ch++) o[d + ch] = (c[i00 + ch] * (1 - fx) + c[i10 + ch] * fx) * (1 - fy) + (c[i01 + ch] * (1 - fx) + c[i11 + ch] * fx) * fy;
  }
  return o;
};

function resize(im, w, h) {
  const px = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = Math.min(im.w - 1, Math.floor((x * im.w) / w)), sy = Math.min(im.h - 1, Math.floor((y * im.h) / h));
    px.set(im.px.subarray((sy * im.w + sx) * 3, (sy * im.w + sx) * 3 + 3), (y * w + x) * 3);
  }
  return { w, h, px };
}

const srtTime = (ms) => { const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60, z = Math.floor(ms % 1000); return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(z).padStart(3, "0")}`; };

/**
 * Subtitles from aligned word times, showing the ORIGINAL script ("$9.99", "PN-4521A") even though
 * the mouth followed the spoken form. `map` (from toSpoken) takes spoken indices back to the script.
 */
export function subtitles(spoken, words, endMs, script = null, map = null) {
  if (!words.length) return "";
  if (script && map) {
    // keep one entry per original token: spoken words inside "$9.99" all point into the same token
    const orig = [];
    for (const w of words) {
      const i = map[Math.min(map.length - 1, w.index)];
      const start = script.slice(0, i + 1).search(/\S+$/); // beginning of the original token
      if (!orig.length || start > orig[orig.length - 1].index) orig.push({ index: Math.max(0, start), t: w.t });
    }
    words = orig; spoken = script;
  }
  const lines = [];
  let cur = null;
  words.forEach((w, i) => {
    const next = words[i + 1];
    const text = spoken.slice(w.index, next ? next.index : spoken.length).trim();
    // ≤ 42 characters per line; a short sentence ending may stretch to 50 instead of being left alone
    const len = (cur ? cur.text.length + 1 : 0) + text.length, limit = /[.!?]$/.test(text) ? 50 : 42;
    if (!cur || len > limit || /[.!?]$/.test(cur.text)) { cur = { start: w.t, end: w.t, text }; lines.push(cur); }
    else cur.text += " " + text;
    cur.end = next ? Math.min(next.t, w.t + 1200) : Math.min(endMs, w.t + 1500);
  });
  return lines.map((l, i) => `${i + 1}\n${srtTime(l.start)} --> ${srtTime(Math.max(l.end, l.start + 700))}\n${l.text}\n`).join("\n");
}

function layoutFilter(format, W, H, logo, label, burnSrt) {
  const lab = label ? `,drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf:text='${label.replace(/[':]/g, "")}':x=(w-tw)/2:y=36:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=8` : "";
  if (format === "raw") return { filter: `[0:v]null${lab}[v]`, size: [W, H] };
  const [OW, OH] = format === "vertical" ? [1080, 1920] : [1920, 1080];
  const fg = format === "vertical" ? `scale=1080:-2:flags=lanczos` : `scale=-2:1080:flags=lanczos`;
  const fgY = format === "vertical" ? 160 : 0;
  let f = `[0:v]split=2[a][b];[a]scale=${OW}:${OH}:force_original_aspect_ratio=increase,crop=${OW}:${OH},boxblur=28:2,eq=brightness=-0.18:saturation=0.8[bg];[b]${fg}[fg];[bg][fg]overlay=(W-w)/2:${fgY}[c0]`;
  // vertical videos are usually watched muted: captions burned in the free area under the face
  f += burnSrt && format === "vertical"
    ? `;[c0]subtitles=filename='${burnSrt}':fontsdir=/usr/share/fonts/truetype/dejavu:force_style='FontName=DejaVu Sans,FontSize=13,Bold=1,PrimaryColour=&H00FFFFFF,OutlineColour=&H80000000,BorderStyle=1,Outline=1.2,Shadow=0,Alignment=2,MarginV=40'[c]`
    : `;[c0]null[c]`;
  if (logo) {
    const lh = format === "vertical" ? 120 : 96;
    f += `;[1:v]scale=-1:${lh}[lg];[c][lg]overlay=W-w-36:H-h-28,drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:text='Powered by':x=W-${lh}-36-tw-14:y=H-28-${Math.round(lh / 2)}-th/2:fontsize=${format === "vertical" ? 30 : 24}:fontcolor=white@0.85${lab}[v]`;
  } else f += `,null${lab}[v]`;
  return { filter: f, size: [OW, OH] };
}

export async function render(opts) {
  const a = { ...parseArgs([]), ...opts };
  if (!a.out) throw new Error("Falta --out");
  if (!a.audio && a.tts === "kokoro" && a.script) {
    // natural voice generated here (Kokoro-82M, Apache 2.0) from the same spoken text the mouth follows
    fs.mkdirSync(path.dirname(path.resolve(a.out)), { recursive: true });
    a.audio = a.out + "_voz.wav";
    const voice = a.voice || (a.lang === "en" ? "af_heart" : "ef_dora");
    const r = spawnSync("python3", [path.join(ROOT, "tools/avatar-voice/kokoro_tts.py"), toSpoken(a.script, a.lang).text, a.audio, "--voice", voice, "--lang", a.lang, "--speed", String(a.speed || 1)], { stdio: ["ignore", "inherit", "inherit"] });
    if (r.status !== 0) throw new Error("No se pudo generar la voz (instala kokoro-onnx y corre tools/avatar-voice/get_models.sh)");
  }
  if (!a.audio) throw new Error("Falta --audio (o usa --tts kokoro con --script)");
  const { x, sr } = decodeAudio(a.audio);
  const durMs = (x.length / sr) * 1000;
  const sp = a.script ? toSpoken(a.script, a.lang) : { text: "", map: [] };
  const spoken = sp.text;
  const t0 = Date.now();
  const legacy = a.engine === "v1";
  const face = new Face(legacy ? path.join(ROOT, "tools/avatar-video/legacy-v1-face") : a.avatar, legacy);
  const startF = Math.round(a.start * a.fps);
  const frames = Math.ceil(((a.dur ? Math.min(durMs, (a.start + a.dur) * 1000) : durMs) / 1000) * a.fps);
  const sync = legacy ? { keys: [], words: [] } : keysFor(a.engine, { x, sr, spoken, lang: a.lang, durMs });
  const track = legacy ? await v1Track(spoken, a.lang, frames, a.fps, durMs) : weightTrack(sync.keys, frames, a.fps, face.man.params || {});
  const head = a.head ?? (face.man.params?.headMotion ?? 0.5);
  fs.mkdirSync(path.dirname(path.resolve(a.out)), { recursive: true });
  const formats = a.format === "both" ? ["horizontal", "vertical"] : [a.format];
  const outputs = [];
  let srtPath = null;
  if (a.subs && sync.words?.length) { srtPath = a.out + ".srt"; fs.writeFileSync(srtPath, subtitles(spoken, sync.words, durMs, a.script, sp.map)); }
  for (const fmt of formats) {
    const file = a.raw || `${a.out}_${fmt}.mp4`;
    const { filter } = layoutFilter(fmt, face.W, face.H, a.logo && fmt !== "raw", a.label, a.start ? null : srtPath);
    const args = ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${face.W}x${face.H}`, "-r", String(a.fps), "-i", "-"];
    if (a.logo && fmt !== "raw") args.push("-i", path.join(ROOT, "public/app-icons/powered-by-logo.webp"));
    args.push("-ss", String(a.start), ...(a.dur ? ["-t", String(a.dur)] : []), "-i", a.audio);
    const audioIdx = a.logo && fmt !== "raw" ? 2 : 1;
    if (srtPath && fmt !== "raw") args.push("-itsoffset", String(-a.start), "-i", srtPath);
    args.push("-filter_complex", filter, "-map", "[v]", "-map", `${audioIdx}:a`);
    if (srtPath && fmt !== "raw") args.push("-map", `${audioIdx + 1}:s`, "-c:s", "mov_text", "-metadata:s:s:0", `language=${a.lang === "en" ? "eng" : "spa"}`);
    args.push("-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", file);
    const ff = spawn("ffmpeg", args, { stdio: ["pipe", "inherit", "inherit"] });
    const done = new Promise((res, rej) => ff.on("close", c => (c === 0 ? res() : rej(new Error("ffmpeg " + c)))));
    for (let f = startF; f < frames; f++) {
      const buf = face.frame(track[f], f / a.fps, head);
      if (!ff.stdin.write(Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength))) await new Promise(r => ff.stdin.once("drain", r));
    }
    ff.stdin.end();
    await done;
    outputs.push(file);
  }
  const info = { audio: path.basename(a.audio), engine: a.engine, lang: a.lang, durationS: +(durMs / 1000).toFixed(2), fps: a.fps, frames: frames - startF, alignMs: sync.alignMs ?? null, renderS: +((Date.now() - t0) / 1000).toFixed(1), words: sync.words, islands: sync.islands, spoken, outputs };
  fs.writeFileSync(a.out + ".json", JSON.stringify(info, null, 1));
  return info;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  render(parseArgs(process.argv.slice(2))).then(i => console.log(`Listo: ${i.outputs.join(", ")} · ${i.durationS}s de audio · alineación ${i.alignMs} ms · render ${i.renderS}s`)).catch(e => { console.error(e.message); process.exit(1); });
}
