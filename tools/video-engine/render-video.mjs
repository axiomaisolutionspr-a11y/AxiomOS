#!/usr/bin/env node
// AxiomAI Video Engine — renders a video spec (app/lib/video-engine/spec.mjs) to MP4.
// Own pipeline, no third-party video service: ffmpeg (compositing/encoding), Kokoro (voice),
// audio-align (word timing), avatar presenter (tools/avatar-video), libass (text and captions).
//
//   node tools/video-engine/render-video.mjs examples/promo.json out/promo.mp4
//
// Per scene: voice → length → background (color/gradient/image Ken Burns/video) + image layers +
// presenter → scene clip. Then: transitions (xfade) → text & karaoke captions (ASS) → logo and
// "Powered by AxiomAI" → music with ducking → loudness −14 LUFS → H.264/AAC MP4.
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { alignAudio } from "../../app/lib/avatar-engine/audio-align.mjs";
import { toSpoken } from "../../app/lib/avatar-engine/spoken.mjs";
import { buildASS } from "../../app/lib/video-engine/ass.mjs";
import { normalizeSpec, timeline } from "../../app/lib/video-engine/spec.mjs";
import { checkQuality } from "../../app/lib/video-engine/quality.mjs";
import { characterById } from "../../app/lib/video-engine/characters.mjs";
import { levelMusic, musicChain } from "./music_level.mjs";
import { runAvatarAudit, exportVerdict, QA_MODES } from "./avatar_gate.mjs";
import { checkSafeZones } from "./safe_zone.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FONTS = path.join(ROOT, "tools/video-engine/fonts");
const TRANS = 0.5;

function ff(args, label) {
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`ffmpeg (${label}): ${r.stderr?.toString().slice(-1200)}`);
}
const probeDur = (f) => Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).stdout.toString()) || 0;
const resolveSrc = (src, base) => (src.startsWith("/") && fs.existsSync(path.join(ROOT, "public", src)) ? path.join(ROOT, "public", src) : path.isAbsolute(src) ? src : path.resolve(base, src));
const hex = (c) => String(c || "#000000").replace("#", "0x");

function decodeMono(file, sr = 16000) {
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", String(sr), "-f", "f32le", "-"], { maxBuffer: 1 << 30 });
  return new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.byteLength / 4);
}

/** Voiceover → wav + words with the ORIGINAL script text (captions show "$9.99", not "nueve dólares…"). */
function voiceFor(scene, spec, dir, i, base = process.cwd()) {
  const wav = path.join(dir, `s${i}_voz.wav`);
  const sp = toSpoken(scene.voiceover, spec.lang);
  // recorded voice (the character's own or approved voice): used as-is, only resampled; words aligned to its text
  const r = scene.voiceFile
    ? spawnSync("ffmpeg", ["-v", "error", "-y", "-i", resolveSrc(scene.voiceFile, base), "-ac", "1", "-ar", "16000", wav], { stdio: ["ignore", "ignore", "pipe"] })
    : spawnSync("python3", [path.join(ROOT, "tools/avatar-voice/kokoro_tts.py"), sp.text, wav, "--voice", spec.voice.voice, "--lang", spec.lang, "--speed", String(spec.voice.speed || 1)], { stdio: ["ignore", "ignore", "pipe"] });
  if (r.status !== 0) throw new Error("Voz: " + r.stderr.toString().slice(-400));
  const x = decodeMono(wav);
  const a = alignAudio(x, 16000, sp.text, spec.lang);
  const words = [];
  for (const w of a.words) {
    const oi = sp.map[Math.min(sp.map.length - 1, w.index)];
    const start = scene.voiceover.slice(0, oi + 1).search(/\S+$/);
    if (!words.length || start > words[words.length - 1].i) words.push({ i: start, t: w.t / 1000 });
  }
  words.forEach((w, k) => { w.text = scene.voiceover.slice(w.i, words[k + 1]?.i ?? scene.voiceover.length).trim(); });
  // cloned voice (character with a reference recording + models installed): same words and timing, their timbre
  if (!scene.voiceFile && spec.voice.clone && neuralReady().voice) {
    const cloned = path.join(dir, `s${i}_voz_clon.wav`);
    const c = spawnSync("python3", [path.join(ROOT, "tools/avatar-voice/clone_voice.py"), wav, path.join(ROOT, spec.voice.clone), cloned], { stdio: ["ignore", "ignore", "pipe"] });
    if (c.status === 0) return { wav: cloned, dur: probeDur(cloned), words: words.filter(w => w.text) };
    process.stderr.write("Voz clonada no disponible, uso la voz base: " + c.stderr.toString().slice(-300) + "\n");
  }
  return { wav, dur: probeDur(wav), words: words.filter(w => w.text) };
}

/** Open models for the neural presenter installed? (tools/avatar-neural/get_models.sh) */
const MODELS = process.env.MODELS_DIR || "/home/claude/models";
function neuralReady() {
  const ok = (f) => fs.existsSync(path.join(MODELS, f));
  return { voice: ok("openvoice/fp16/converter.onnx"), lips: ok("musetalk/musetalkV15/unet.pth") && ok("mediapipe/face_landmarker.task") };
}

/** Background clip for one scene. */
// ── Optional GPU worker (our own server running open models: Wan 2.2 for animated clips, MuseTalk for
// lip sync on any face). Not configured → everything below falls back to free CPU paths.
// Protocol: POST {AXIOM_GPU_WORKER}/{task} with JSON, answer = MP4 bytes. See docs/video-engine/GPU_WORKER.md.
const GPU = process.env.AXIOM_GPU_WORKER || "";
function gpuTask(task, body, out) {
  const r = spawnSync(process.execPath, ["-e", `fetch(process.argv[1],{method:"POST",headers:{"content-type":"application/json"},body:require("fs").readFileSync(0)}).then(async r=>{if(!r.ok)throw new Error(r.status+" "+await r.text());require("fs").writeFileSync(process.argv[2],Buffer.from(await r.arrayBuffer()))}).catch(e=>{console.error(e.message);process.exit(1)})`, `${GPU.replace(/\/$/, "")}/${task}`, out], { input: JSON.stringify(body), maxBuffer: 1 << 28, timeout: 15 * 60 * 1000 });
  if (r.status !== 0) throw new Error(`Servidor GPU (${task}): ${String(r.stderr).trim() || "sin respuesta"}`);
  return out;
}
const b64 = (f) => fs.readFileSync(f).toString("base64");

/** "generated" background → animated clip (GPU) or a free fallback (still image with Ken Burns / brand gradient). */
function resolveGenerated(scene, spec, len, dir, i, base, log) {
  const bg = scene.background;
  if (GPU) {
    const out = path.join(dir, `s${i}_generado.mp4`);
    gpuTask("i2v", { prompt: bg.prompt || "", image: bg.image ? b64(resolveSrc(bg.image, base)) : null, seconds: Math.min(10, Math.ceil(len)), w: spec.w, h: spec.h, fps: spec.fps, seed: bg.seed ?? 7 }, out);
    return { ...bg, type: "video", src: out };
  }
  log(`  escena ${i + 1}: fondo animado por IA pendiente del servidor GPU → ${bg.image ? "imagen con movimiento de cámara" : "degradado de marca"} (gratis).`);
  return bg.image ? { ...bg, type: "image", src: bg.image, kenburns: true } : { type: "gradient" };
}

let LOG = (m) => process.stderr.write(m + "\n");

function background(scene, spec, len, out, base) {
  const { w, h, fps } = spec, bg = scene.background, frames = Math.ceil(len * fps);
  const common = ["-t", len.toFixed(3), "-r", String(fps), "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", out];
  if (bg.type === "color") return ff(["-f", "lavfi", "-i", `color=c=${hex(bg.value || spec.brand.secondary)}:s=${w}x${h}:r=${fps}`, ...common], "fondo color");
  if (bg.type === "gradient") {
    const [c0, c1] = bg.colors || [spec.brand.secondary, spec.brand.primary];
    return ff(["-f", "lavfi", "-i", `gradients=s=${w}x${h}:c0=${hex(c0)}:c1=${hex(c1)}:x0=0:y0=0:x1=${w}:y1=${h}:speed=0.008:r=${fps}`, ...common], "fondo degradado");
  }
  const src = resolveSrc(bg.src, base);
  // legibility: busy photos/screens behind lists or long text get a soft blur (bg.blur overrides; 0 = off)
  const texty = (scene.layers || []).some((l) => l.type === "text" && (l.style === "bullets" || l.style === "subtitle"));
  const blur = bg.blur ?? (texty ? 14 : 0);
  const fx = `${blur ? `,gblur=sigma=${blur}` : ""}${bg.dim ? `,eq=brightness=-${bg.dim}` : ""}`;
  if (bg.type === "image") {
    // cover, then slow zoom (Ken Burns) toward the center
    const zoom = bg.kenburns === false ? "1" : `min(1+0.10*on/${frames},1.10)`;
    return ff(["-loop", "1", "-i", src, "-vf", `scale=${w * 2}:${h * 2}:force_original_aspect_ratio=increase,crop=${w * 2}:${h * 2},zoompan=z='${zoom}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${w}x${h}:fps=${fps}${fx}`, ...common], "fondo imagen");
  }
  return ff(["-stream_loop", "-1", "-i", src, "-an", "-vf", `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},fps=${fps}${fx}`, ...common], "fondo video");
}

/** Presenter video (talking avatar) for the scene's voice, using the avatar engine. */
async function presenter(layer, scene, spec, voice, dir, i) {
  const { render } = await import(path.join(ROOT, "tools/avatar-video/render.mjs"));
  const raw = path.join(dir, `s${i}_presentador.mp4`);
  await render({ audio: voice.wav, script: scene.voiceover, lang: spec.lang, format: "raw", raw, out: path.join(dir, `s${i}_presentador`), logo: false, subs: false, fps: spec.fps, avatar: resolveSrc(layer.avatar, ROOT), label: "" });
  return raw;
}

/**
 * Person speaking the scene's voice with lip sync.
 *  - presenter / face = avatar folder (manifest.json): our own engine, free, on CPU (any person who
 *    recorded an authorized video, built with tools/avatar-builder).
 *  - face = photo or video: needs the GPU worker (MuseTalk, MIT).
 */
async function talkingClip(layer, scene, spec, voice, dir, i, base) {
  const face = layer.type === "presenter" ? layer.avatar : layer.face;
  const ch = characterById(face); // platform character by id ("rolando", "axira")
  const dirFace = ch ? path.join(ROOT, ch.folder) : resolveSrc(face, base);
  if (ch?.neural && layer.engine !== "fotos" && neuralReady().lips) {
    // neural mouth (MuseTalk 1.5, CPU) over the character's real video: real head, eyes and body
    const out = path.join(dir, `s${i}_neural.mp4`);
    const body = longBody(ch, scene, spec, voice, dir, i) || path.join(ROOT, ch.neural.video);
    const r = spawnSync("python3", [path.join(ROOT, "tools/avatar-neural/musetalk_cpu.py"), "--video", body, "--audio", voice.wav,
      "--out", out, "--fps", "25", "--retouch", String(ch.neural.retouch ?? 0),
      // what is said → lips close on p/b/m/v at the aligned times (closed-mouth reference, pauses, smoothing are defaults)
      ...(scene.voiceover ? ["--text", scene.voiceover, "--lang", spec.lang || "es"] : [])], { stdio: ["ignore", "ignore", "pipe"], timeout: 3 * 3600 * 1000 });
    if (r.status === 0 && fs.existsSync(out)) return humanize(out, ch, scene, spec, dir, i);
    process.stderr.write(`Boca neuronal falló, uso el avatar de fotos: ${String(r.stderr).slice(-400)}\n`);
    spec._qa.push({ scene: i + 1, character: ch.id, fallback: "boca neuronal falló → avatar de fotos" });
  }
  if (fs.existsSync(path.join(dirFace, "manifest.json"))) return presenter({ ...layer, avatar: dirFace }, scene, spec, voice, dir, i);
  if (!GPU) throw new Error(`Escena ${i + 1}: para que hable una foto o video ("${face}") hace falta el servidor GPU. Gratis: crea el avatar con tools/avatar-builder (video autorizado de 20 s) y usa su carpeta.`);
  const out = path.join(dir, `s${i}_habla.mp4`);
  return gpuTask("talk", { face: b64(dirFace), faceName: path.basename(dirFace), audio: b64(voice.wav), fps: spec.fps }, out);
}

/**
 * Body as long as the voice (no rewinding loop), with planned blinks and brows on questions: the character's own
 * motion template is extended with a motion graph (tools/avatar-portrait/extend_motion.py) and LivePortrait renders
 * it from the authorized frontal frame. CPU cost ≈ 4 s per frame, so it only runs when the voice is longer than the
 * stock body and AXIOM_LONG_BODY=1 (or neural.longBody.always). Cached by voice + text. Any failure → stock body.
 */
function longBody(ch, scene, spec, voice, dir, i) {
  const lb = ch.neural?.longBody;
  if (!lb) return null;
  const stock = path.join(ROOT, ch.neural.video), need = probeDur(voice.wav);
  if (!(lb.always || process.env.AXIOM_LONG_BODY === "1") || need <= probeDur(stock) + 0.5) return null;
  const key = crypto.createHash("sha1").update(fs.readFileSync(voice.wav)).update(String(scene.voiceover || "")).update(JSON.stringify(lb)).digest("hex").slice(0, 16);
  const cache = path.join(process.env.NEURAL_CACHE || path.join(process.env.HOME || "/tmp", ".cache/axiomai-neural"), `cuerpo_${ch.id}_${key}.mp4`);
  if (fs.existsSync(cache)) return cache;
  const pkl = path.join(dir, `s${i}_movimiento.pkl`);
  const text = scene.voiceover ? ["--text", scene.voiceover, "--lang", spec.lang || "es"] : [];
  let r = spawnSync("python3", [path.join(ROOT, "tools/avatar-portrait/extend_motion.py"), path.join(ROOT, lb.motion), pkl, "--audio", voice.wav, ...text,
    "--seed", String(i + 7), "--plan-out", path.join(dir, `s${i}_plan_cuerpo.json`)], { stdio: ["ignore", "ignore", "pipe"], timeout: 600 * 1000 });
  if (r.status !== 0 || !fs.existsSync(pkl)) { process.stderr.write(`Cuerpo largo no planificado: ${String(r.stderr).slice(-300)}\n`); return null; }
  fs.mkdirSync(path.dirname(cache), { recursive: true });
  r = spawnSync("python3", [path.join(ROOT, "tools/avatar-portrait/liveportrait_cpu.py"), "--source", path.join(ROOT, lb.source), "--driving", pkl, "--out", cache],
    { stdio: ["ignore", "ignore", "pipe"], timeout: 6 * 3600 * 1000 });
  if (r.status !== 0 || !fs.existsSync(cache)) { process.stderr.write(`Cuerpo largo no generado: ${String(r.stderr).slice(-300)}\n`); return null; }
  return cache;
}

/** Real library frames of a character: repo paths, "~/" paths and simple "*.mp4" folder globs. */
function libraryOf(ch) {
  const out = [];
  for (const p of ch.neural?.library || []) {
    const abs = p.startsWith("~/") ? path.join(process.env.HOME || "", p.slice(2)) : path.isAbsolute(p) ? p : path.join(ROOT, p);
    if (abs.endsWith("*.mp4")) { const d = path.dirname(abs); if (fs.existsSync(d)) for (const f of fs.readdirSync(d).sort()) if (f.endsWith(".mp4")) out.push(path.join(d, f)); }
    else if (fs.existsSync(abs)) out.push(abs);
  }
  return out;
}

/**
 * After MuseTalk: (1) real mouths retrieved from the person's own recordings (sharp, no blurry patch; falls back to
 * MuseTalk when the library has no similar mouths), (2) behaviour layer: real blinks, head nods with intent, breathing,
 * (3) mouth/voice offset corrected when measured ≥ 1 frame, (4) quality audit saved next to the clip (docs/avatar-engine/TEST_RESULTS.md). Each step keeps the previous clip
 * if it fails, so a render never breaks because of them.
 */
function humanize(clip, ch, scene, spec, dir, i) {
  const lib = libraryOf(ch);
  let cur = clip;
  const text = scene.voiceover ? ["--text", scene.voiceover, "--lang", spec.lang || "es"] : [];
  if (lib.length) {
    const o = path.join(dir, `s${i}_boca_real.mp4`);
    const r = spawnSync("python3", [path.join(ROOT, "tools/avatar-neural/mouth_retrieval.py"), "--driven", cur, ...lib.flatMap((l) => ["--library", l]), "--out", o, ...text],
      { stdio: ["ignore", "ignore", "pipe"], timeout: 3600 * 1000 });
    if (r.status === 0 && fs.existsSync(o)) cur = o; else process.stderr.write(`Bocas reales no aplicadas: ${String(r.stderr).slice(-300)}\n`);
  }
  if (ch.neural?.behavior !== false) {
    const o = path.join(dir, `s${i}_conducta.mp4`);
    const r = spawnSync("python3", [path.join(ROOT, "tools/avatar-behavior/behavior.py"), "--video", cur, ...lib.flatMap((l) => ["--library", l]), "--out", o, "--seed", String(i + 7),
      ...(typeof ch.neural?.behavior === "object" ? ["--head", String(ch.neural.behavior.head ?? 1), "--blinks", String(ch.neural.behavior.blinks ?? 14)] : [])],
      { stdio: ["ignore", "ignore", "pipe"], timeout: 3600 * 1000 });
    if (r.status === 0 && fs.existsSync(o)) cur = o; else process.stderr.write(`Conducta no aplicada: ${String(r.stderr).slice(-300)}\n`);
  }
  {  // measured mouth/voice offset ≥ 1 frame → corrected (the audio is never moved)
    const o = path.join(dir, `s${i}_sincro.mp4`);
    const r = spawnSync("python3", [path.join(ROOT, "tools/avatar-qa/fix_av_offset.py"), cur, o, ...text], { stdio: ["ignore", "ignore", "pipe"], timeout: 1800 * 1000 });
    if (r.status === 0 && fs.existsSync(o)) cur = o;
  }
  // quality gate: the result is RECORDED and decides the export label (tools/video-engine/avatar_gate.mjs)
  const audit = runAvatarAudit(cur, path.join(dir, `s${i}_calidad.json`), { script: path.join(ROOT, "tools/avatar-qa/audit.py"), mode: spec._qaMode,
    refJson: ch.neural?.qaRef ? path.join(ROOT, ch.neural.qaRef) : null, text: scene.voiceover });
  spec._qa.push({ scene: i + 1, character: ch.id, audit });
  return cur;
}

/** Composites one scene (background + images + presenter + voice) into a clip. */
async function sceneClip(scene, spec, len, voice, dir, i, base) {
  const { w, h, fps } = spec, u = Math.min(w, h) / 1080;
  const bgFile = path.join(dir, `s${i}_fondo.mp4`);
  if (scene.background.type === "generated") scene = { ...scene, background: resolveGenerated(scene, spec, len, dir, i, base, LOG) };
  background(scene, spec, len, bgFile, base);
  const inputs = ["-i", bgFile];
  const chains = [];
  let last = "[0:v]", n = 1;
  for (const l of scene.layers) {
    if (l.type === "image") {
      inputs.push("-loop", "1", "-t", len.toFixed(3), "-i", resolveSrc(l.src, base));
      const lw = Math.round(l.w * w), x = Math.round(l.x * w - lw / 2);
      const t0 = l.start ?? 0.2, t1 = l.end ?? len - 0.2;
      const pop = l.anim === "pop" ? `,scale=w='${lw}*min(1,0.6+0.4*(t-${t0})/0.3)':h=-1:eval=frame` : "";
      chains.push(`[${n}:v]format=rgba,scale=${lw}:-1${pop},fade=in:st=${t0}:d=0.3:alpha=1,fade=out:st=${Math.max(t0, t1 - 0.25)}:d=0.25:alpha=1[im${n}]`);
      chains.push(`${last}[im${n}]overlay=x='${x}+(${lw}-overlay_w)/2':y='${Math.round(l.y * h)}-overlay_h/2':enable='between(t,${t0},${t1})'[v${n}]`);
      last = `[v${n}]`; n++;
    } else if (l.type === "presenter" || l.type === "talking") {
      const pv = await talkingClip(l, scene, spec, voice, dir, i, base);
      inputs.push("-i", pv);
      const pos = l.position;
      if (pos === "full") {
        // vertical: the face goes to the upper half (captions under the chin, app UI at the bottom); the gap left
        // at the bottom is filled with a blurred copy of the same shot (no black bars, no stretching)
        const lift = h > w ? Math.round(h * 0.13) : 0;
        chains.push(`[${n}:v]fps=${fps},scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},split[pa${n}][pb${n}]`);
        chains.push(`[pa${n}]scale=${Math.round(w / 8)}:${Math.round(h / 8)},gblur=sigma=6,scale=${w}:${h},eq=brightness=-0.08[pbg${n}]`);
        chains.push(`[pbg${n}][pb${n}]overlay=0:${-lift}[p${n}]`);
        chains.push(`${last}[p${n}]overlay=0:0:shortest=0[v${n}]`);
      } else if (pos === "circle-br" || pos === "circle-bl") {
        const d = Math.round(Math.min(w, h) * 0.34);
        chains.push(`[${n}:v]crop=360:360:60:40,scale=${d}:${d},fps=${fps},format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lt(hypot(X-${d / 2},Y-${d / 2}),${d / 2 - 2}),255,0)'[p${n}]`);
        const x = pos === "circle-br" ? w - d - Math.round(50 * u) : Math.round(50 * u);
        chains.push(`${last}[p${n}]overlay=${x}:${h - d - Math.round((h > w ? 420 : 160) * u)}:shortest=0[v${n}]`);
      } else {
        // left/right: avatar card filling the side, rounded by a soft vignette
        const ph = Math.round(h * (h > w ? 0.5 : 0.86)), pw = Math.round(ph * 480 / 576);
        const x = pos === "left" ? Math.round(60 * u) : w - pw - Math.round(60 * u);
        chains.push(`[${n}:v]scale=${pw}:${ph},fps=${fps},format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='255*min(1,min(min(X,W-X),min(Y,H-Y))/24)'[p${n}]`);
        chains.push(`${last}[p${n}]overlay=${x}:${h - ph - (h > w ? Math.round(560 * u) : 0)}:shortest=0[v${n}]`);
      }
      last = `[v${n}]`; n++;
    }
  }
  const audioIdx = n;
  if (voice) inputs.push("-i", voice.wav); else inputs.push("-f", "lavfi", "-t", len.toFixed(3), "-i", "anullsrc=r=48000:cl=stereo");
  const fc = chains.length ? chains.join(";") + `;${last}null[vout]` : `[0:v]null[vout]`;
  const out = path.join(dir, `s${i}.mp4`);
  ff([...inputs, "-filter_complex", `${fc};[${audioIdx}:a]aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${len.toFixed(3)}[aout]`, "-map", "[vout]", "-map", "[aout]", "-t", len.toFixed(3), "-r", String(fps), "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-c:a", "pcm_s16le", out.replace(/\.mp4$/, ".mkv")], `escena ${i + 1}`);
  return out.replace(/\.mp4$/, ".mkv");
}

export async function renderVideo(specInput, outFile, opts = {}) {
  const t0 = Date.now();
  const spec = normalizeSpec(specInput);
  // QA mode: "preview" (default; drafts) or "comercial" (strict). Not part of the spec on purpose: the client
  // cannot mark its own video as commercially approved.
  spec._qaMode = QA_MODES.includes(opts.mode) ? opts.mode : QA_MODES.includes(process.env.AXIOM_QA_MODE) ? process.env.AXIOM_QA_MODE : "preview";
  spec._qa = [];
  const base = opts.base || process.cwd();
  fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
  const dir = opts.workDir || fs.mkdtempSync(path.join(path.dirname(path.resolve(outFile)), ".render-"));
  const log = opts.log || ((m) => process.stderr.write(m + "\n"));
  LOG = log;
  const pre = checkQuality(spec);
  for (const x of pre.issues) log(`[calidad ${x.level}] ${x.msg}`);

  // a platform character brings its own voice unless the spec chose one
  const chUsed = spec.scenes.flatMap(sc => sc.layers).map(l => characterById(l.face || l.avatar)).find(Boolean);
  if (chUsed && !(specInput.voice && specInput.voice.voice)) spec.voice.voice = chUsed.voice[spec.lang] || spec.voice.voice;
  if (chUsed?.clone && !(specInput.voice && specInput.voice.clone === false)) spec.voice.clone = chUsed.clone;

  // 1) voices and scene lengths
  const voices = spec.scenes.map((sc, i) => { if (!sc.voiceover || spec.voice.engine === "none") return null; log(`voz escena ${i + 1}${sc.voiceFile ? " (grabada)" : ""}…`); return voiceFor(sc, spec, dir, i, base); });
  spec.scenes.forEach((sc, i) => { sc.length = Math.max(sc.duration || 0, voices[i] ? voices[i].dur + 0.35 : 0, 1.5); });
  const tl = timeline(spec.scenes, TRANS);
  spec.scenes.forEach((sc, i) => { sc.start = tl[i].start; sc.end = tl[i].end; const talk = sc.layers.some(l => (l.type === "talking" || l.type === "presenter") && l.position === "full"); sc.words = (voices[i]?.words || []).map(w => ({ text: w.text, t: sc.start + w.t, talk })); });

  // 2) scene clips
  const clips = [];
  for (let i = 0; i < spec.scenes.length; i++) { log(`escena ${i + 1}/${spec.scenes.length}…`); clips.push(await sceneClip(spec.scenes[i], spec, spec.scenes[i].length, voices[i], dir, i, base)); }

  // 3) transitions
  let joined = clips[0];
  if (clips.length > 1) {
    const inputs = clips.flatMap(c => ["-i", c]);
    const v = [], a = [];
    let lv = "[0:v]", la = "[0:a]", acc = spec.scenes[0].length;
    for (let i = 1; i < clips.length; i++) {
      const ov = tl[i].overlap, tr = spec.scenes[i].transition;
      if (ov > 0 && tr !== "none") {
        v.push(`${lv}[${i}:v]xfade=transition=${tr}:duration=${ov.toFixed(3)}:offset=${(acc - ov).toFixed(3)}[xv${i}]`);
        a.push(`${la}[${i}:a]acrossfade=d=${ov.toFixed(3)}:c1=tri:c2=tri[xa${i}]`);
      } else {
        v.push(`${lv}[${i}:v]concat=n=2:v=1:a=0[xv${i}]`);
        a.push(`${la}[${i}:a]concat=n=2:v=0:a=1[xa${i}]`);
      }
      lv = `[xv${i}]`; la = `[xa${i}]`; acc += spec.scenes[i].length - ov;
    }
    joined = path.join(dir, "unido.mkv");
    ff([...inputs, "-filter_complex", [...v, ...a].join(";"), "-map", lv, "-map", la, "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-c:a", "pcm_s16le", joined], "transiciones");
  }
  const total = tl[tl.length - 1].end;

  // 4) text, captions, logo, seal, music, loudness
  const assFile = path.join(dir, "textos.ass");
  fs.writeFileSync(assFile, buildASS(spec, spec.scenes));
  const u = Math.min(spec.w, spec.h) / 1080;
  const inputs = ["-i", joined];
  const vf = [`[0:v]subtitles=filename='${assFile}':fontsdir='${FONTS}'[t0]`];
  let lastV = "[t0]", idx = 1;
  if (spec.brand.logo) {
    inputs.push("-i", resolveSrc(spec.brand.logo, base));
    // inside the platform safe zone (vertical apps cover the top ~240 px and the sides ~120 px)
    const lx = spec.h > spec.w ? 130 : Math.round(40 * u), ly = spec.h > spec.w ? 290 : Math.round(36 * u);
    vf.push(`[${idx}:v]scale=-1:${Math.round(84 * u)}[lg]`, `${lastV}[lg]overlay=${lx}:${ly}[t1]`);
    lastV = "[t1]"; idx++;
  }
  if (spec.brand.poweredBy) {
    inputs.push("-i", path.join(ROOT, "public/app-icons/powered-by-logo.webp"));
    const lh = Math.round((spec.h > spec.w ? 64 : 86) * u), from = Math.max(0, total - 4);
    // vertical: top-right inside the safe zone (same row as the logo), so it never meets captions or the CTA
    const vert = spec.h > spec.w, by = vert ? 290 : spec.h - Math.round(26 * u) - lh;
    const bx = vert ? `W-w-160` : `W-w-${Math.round(34 * u)}`;
    const tx = vert ? `W-${lh}-160-tw-${Math.round(14 * u)}` : `W-${lh}-${Math.round(50 * u)}-tw`;
    vf.push(`[${idx}:v]scale=-1:${lh}[pb]`, `${lastV}[pb]overlay=${bx}:${by}:enable='gte(t,${from})',drawtext=fontfile='${path.join(FONTS, "Poppins-SemiBold.ttf")}':text='Powered by':fontsize=${Math.round(24 * u)}:fontcolor=white@0.9:x=${tx}:y=${by + Math.round(lh / 2)}-th/2:enable='gte(t,${from})'[t2]`);
    lastV = "[t2]"; idx++;
  }
  let af = `[0:a]aresample=48000[voz]`, lastA = "[voz]";
  // music MEASURED against this video's voice (tools/video-engine/music_level.mjs): ≥ 20 dB under the voice while
  // someone speaks, but not buried (≤ 25 dB); the same ducking chain is used to measure and to mix.
  let musicReport = null;
  if (spec.music) {
    const mfile = resolveSrc(spec.music.src, base);
    let gain = spec.music.duck ? Math.min(spec.music.volume, 0.18) : spec.music.volume;
    try {
      const lv = levelMusic(joined, mfile, total, { duck: !!spec.music.duck, pref: spec.music.volume });
      gain = lv.gain; musicReport = lv.report;
    } catch (e) { log(`nivel de música no medido (uso el fijo): ${e.message}`); }
    inputs.push("-stream_loop", "-1", "-i", mfile);
    af += `;[${idx}:a]aresample=48000,aformat=channel_layouts=stereo[mraw]`;
    if (spec.music.duck) af += `;[voz]asplit=2[voz1][voz2];${musicChain(gain, total, true, "[voz2]", "[mraw]", "[musd]")};[voz1][musd]amix=inputs=2:duration=first:normalize=0[mix]`;
    else af += `;${musicChain(gain, total, false, null, "[mraw]", "[mus]")};[voz][mus]amix=inputs=2:duration=first:normalize=0[mix]`;
    lastA = "[mix]"; idx++;
  }
  // sound design (own effects, tools/video-engine/sfx): whoosh on transitions, pop on key text, riser before the CTA
  const SFX = path.join(ROOT, "tools/video-engine/sfx");
  const cues = [];
  if (spec.sfx !== false) {
    spec.scenes.forEach((sc, i) => {
      if (i > 0 && tl[i].overlap > 0) cues.push({ file: "whoosh.wav", t: Math.max(0, sc.start - 0.12), vol: 0.32 });
      for (const l of sc.layers) if (l.type === "text" && ["title", "callout", "cta"].includes(l.style)) cues.push({ file: "pop.wav", t: sc.start + (l.start ?? 0.15) + 0.05, vol: 0.28 });
      if (i === spec.scenes.length - 1 && i > 0 && sc.layers.some(l => l.style === "cta")) cues.push({ file: "riser.wav", t: Math.max(0, sc.start - 1.1), vol: 0.18 });
    });
  }
  if (cues.length) {
    const labels = [];
    cues.forEach((c, k) => {
      inputs.push("-i", path.join(SFX, c.file));
      const ms = Math.round(c.t * 1000);
      af += `;[${idx}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${ms}|${ms},volume=${c.vol}[fx${k}]`;
      labels.push(`[fx${k}]`); idx++;
    });
    af += `;${lastA}${labels.join("")}amix=inputs=${labels.length + 1}:duration=first:normalize=0[withfx]`;
    lastA = "[withfx]";
  }
  af += `;${lastA}loudnorm=I=-14:TP=-1.5:LRA=11[aout]`;
  ff([...inputs, "-filter_complex", vf.join(";") + ";" + af, "-map", lastV, "-map", "[aout]", "-t", total.toFixed(3), "-r", String(spec.fps), "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", opts.preset || "veryfast", "-crf", "20", "-profile:v", "high", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", outFile], "final");

  const info = { out: outFile, format: spec.format, w: spec.w, h: spec.h, durationS: +total.toFixed(2), scenes: spec.scenes.map((s, i) => ({ id: s.id, start: +s.start.toFixed(2), length: +s.length.toFixed(2), words: s.words.length, voice: !!voices[i] })), renderS: +((Date.now() - t0) / 1000).toFixed(1) };
  info.quality = checkQuality(spec, spec.scenes);
  // text measured where it really lands vs. the destination's interface (tools/video-engine/safe_zone.mjs)
  try {
    const sz = checkSafeZones(spec, total, { fontsDir: FONTS, workDir: dir });
    info.safeZone = sz;
    for (const x of sz.issues) info.quality.issues.push({ level: "aviso", rule: "zona segura", msg: `Texto en la zona "${x.zone}" de ${sz.dest} entre ${x.from_s} y ${x.to_s} s (la interfaz de la app lo tapa).` });
  } catch (e) { info.safeZone = { checked: false, error: e.message }; }
  // avatar gate verdict: in "comercial" an export that is not fully approved is renamed, never left as the approved file
  info.qa = { ...exportVerdict(spec._qa, spec._qaMode), scenes: spec._qa };
  if (spec._qaMode === "comercial" && !info.qa.approved) {
    const blocked = outFile.replace(/(\.[a-z0-9]+)?$/i, (m) => `_NO_APROBADO${m || ".mp4"}`);
    fs.renameSync(outFile, blocked); info.out = blocked;
    log(`[QA comercial] exportación NO aprobada: ${info.qa.problems.map((p) => `escena ${p.scene} ${p.kind} ${p.detail}`).join("; ")}`);
  }
  if (musicReport) {
    info.music = musicReport;
    if (!musicReport.ok) info.quality.issues.push({ level: "aviso", rule: "música", msg: `La música quedó a ${musicReport.separation_db} dB de la voz; debe estar entre 20 y 25 dB por debajo mientras se habla.` });
  }
  if (!opts.keep) fs.rmSync(dir, { recursive: true, force: true });
  return info;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [specFile, out] = process.argv.slice(2);
  if (!specFile || !out) { console.error("Uso: node tools/video-engine/render-video.mjs spec.json salida.mp4"); process.exit(1); }
  renderVideo(JSON.parse(fs.readFileSync(specFile, "utf8")), out, { base: path.dirname(path.resolve(specFile)), keep: process.env.KEEP === "1" })
    .then(i => { console.log(JSON.stringify(i)); if (i.qa && !i.qa.approved) process.exitCode = 3; })
    .catch(e => { console.error(e.message); process.exit(1); });
}
