#!/usr/bin/env node
// AxiomAI — idea → finished video for review. Runs a production plan (app/lib/video-engine/production.mjs):
//
//   node tools/video-engine/produce.mjs plan.json --out ~/axiomai-studio/producciones/<id>
//        [--shots <dir with GPU outputs>]   use rendered shots: <dir>/broll/<scene>.mp4, <dir>/<scene>/final.mp4
//        [--gpu-package]                    also write the GPU job folder (avatar + b-roll shots) to upload to Drive
//        [--no-render]                      documents and assets only
//
// Output folder: 01_brief.md 02_guion.md 03_escenas.md 04_continuidad.md (review documents), assets.json (every
// asset and where it came from: usuario | generado | provisional), spec.json (render spec), <id>_BORRADOR.mp4 or
// <id>.mp4, 05_revision.json/md (measured review), RESUMEN.md (what was made, decisions, what needs the user),
// gpu_job/ (optional). Nothing is reported as made or checked unless this run made or checked it.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { validatePlan, planToSpec, planDocs, gpuShots, spokenText } from "../../app/lib/video-engine/production.mjs";
import { FORMATS } from "../../app/lib/video-engine/spec.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const FONT = ["/usr/share/fonts/opentype/inter/Inter-SemiBold.otf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"].find((f) => fs.existsSync(f));
const WORKER = ["bootstrap_longcat.sh:bootstrap.sh", "longcat_job.py", "broll_job.py", "post.py", "run_job.py", "av_offset.py", "lipsync.sh", "face_landmarker.task", "powered-by-logo.webp"];

const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const flag = (k) => process.argv.includes(k);
const sh = (cmd, args, what) => { const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 26 }); if (r.status !== 0) throw new Error(`${what}: ${(r.stderr || "").slice(-500)}`); return r.stdout; };
const esc = (s) => String(s).replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "’").replace(/%/g, "\\%");

/** Placeholder location card: clearly labeled as provisional so nobody mistakes it for the final set. */
function placeholderCard(loc, plan, out) {
  const { w, h } = FORMATS[plan.format];
  const [c0, c1] = [plan.bible?.brand?.secondary || "#0B1020", plan.bible?.brand?.primary || "#2F6BFF"];
  // label small at the top, away from the center (titles) and the bottom (captions), inside the 9:16 safe zone
  const fs1 = Math.round(Math.min(w, h) * 0.032), fs2 = Math.round(fs1 * 0.7);
  const vf = [`drawtext=fontfile=${FONT}:text='${esc(`AMBIENTE PROVISIONAL · ${loc.name}`)}':fontcolor=white@0.85:fontsize=${fs1}:box=1:boxcolor=black@0.35:boxborderw=${Math.round(fs1 * 0.5)}:x=(w-tw)/2:y=h*0.16`,
    `drawtext=fontfile=${FONT}:text='${esc(`${loc.kind} · se reemplaza por el plano generado o una foto real`)}':fontcolor=white@0.6:fontsize=${fs2}:x=(w-tw)/2:y=h*0.16+${Math.round(fs1 * 2.2)}`].join(",");
  sh("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `gradients=s=${w}x${h}:c0=${c0.replace("#", "0x")}:c1=${c1.replace("#", "0x")}:x0=0:y0=0:x1=${w}:y1=${h}`, "-frames:v", "1", "-vf", vf, out], "tarjeta provisional");
}

async function main() {
  const planPath = process.argv[2];
  if (!planPath || planPath.startsWith("--")) { console.error("uso: produce.mjs plan.json --out carpeta [--shots dir] [--gpu-package] [--no-render]"); process.exit(2); }
  const plan = JSON.parse(fs.readFileSync(planPath, "utf8"));
  const base = path.dirname(path.resolve(planPath));
  const out = path.resolve(arg("--out", path.join(base, `produccion-${plan.id || "video"}`)));
  fs.mkdirSync(out, { recursive: true });
  const id = plan.id || "video";
  const log = (m) => process.stderr.write(m + "\n");

  // 1) plan → review documents + validation
  const v = validatePlan(plan);
  for (const [f, md] of Object.entries(planDocs(plan))) fs.writeFileSync(path.join(out, f), md + "\n");
  fs.copyFileSync(planPath, path.join(out, "plan.json"));
  if (!v.ok) { log("El plan tiene errores:\n- " + v.errors.join("\n- ")); fs.writeFileSync(path.join(out, "RESUMEN.md"), `# ${plan.title}\n\nNo se produjo: el plan tiene errores.\n\n- ${v.errors.join("\n- ")}\n`); process.exit(1); }

  // 2) assets, each with its provenance
  const assets = { locations: {}, shots: {}, voices: {}, refs: {}, provisional: [], music: null };
  const ledger = [];
  const abs = (p) => (path.isAbsolute(p) ? p : path.resolve(base, p.replace(/^~(?=\/)/, process.env.HOME || "")));
  for (const c of plan.bible.characters || []) if (c.reference_image && fs.existsSync(abs(c.reference_image))) { assets.refs[c.id] = abs(c.reference_image); ledger.push({ asset: `referencia de ${c.name}`, source: "usuario", file: c.reference_image, note: "foto aprobada del personaje (identidad y vestuario)" }); }
  const shotsDir = arg("--shots");
  for (const loc of plan.bible.locations || []) {
    if (loc.image && fs.existsSync(abs(loc.image))) { assets.locations[loc.id] = abs(loc.image); ledger.push({ asset: `ambiente ${loc.name}`, source: loc.image_source || "usuario", file: loc.image }); continue; }
    const f = path.join(out, "assets", `ambiente_${loc.id}.png`); fs.mkdirSync(path.dirname(f), { recursive: true });
    placeholderCard(loc, plan, f); assets.locations[loc.id] = f; assets.provisional.push(loc.id);
    ledger.push({ asset: `ambiente ${loc.name}`, source: "provisional", file: path.relative(out, f), note: "tarjeta con el nombre del ambiente; el ambiente real sale del servidor GPU o de una foto del cliente" });
  }
  for (const s of plan.scenes) {
    const cands = shotsDir ? [path.join(shotsDir, "broll", `${s.id}.mp4`), path.join(shotsDir, s.id, "final.mp4")] : [];
    const hit = cands.find((f) => fs.existsSync(f));
    if (hit) { assets.shots[s.id] = hit; ledger.push({ asset: `plano ${s.id}`, source: "generado", file: hit }); }
    const d = (s.dialogue || [])[0];
    if (d?.audio && fs.existsSync(abs(d.audio))) { assets.voices[s.id] = abs(d.audio); ledger.push({ asset: `voz ${s.id}`, source: "usuario", file: d.audio }); }
    else if (spokenText(s)) ledger.push({ asset: `voz ${s.id}`, source: "provisional", note: "voz sintética provisional (Kokoro) para revisar ritmo; no es la voz final del personaje" });
  }
  const total = plan.scenes.reduce((t, s) => t + Number(s.seconds), 0);
  if (plan.music?.src && fs.existsSync(abs(plan.music.src))) { assets.music = abs(plan.music.src); ledger.push({ asset: "música", source: "usuario", file: plan.music.src }); }
  else if (plan.music !== null) {
    const f = path.join(out, "assets", "musica.wav"); fs.mkdirSync(path.dirname(f), { recursive: true });
    sh("python3", [path.join(HERE, "music_bed.py"), f, "--seconds", String(total + 4), "--mood", plan.music?.mood || "calido"], "música");
    assets.music = f; ledger.push({ asset: "música", source: "generado", file: path.relative(out, f), note: `cama musical hecha por código (${plan.music?.mood || "calido"}), propia, sin licencias` });
  }
  fs.writeFileSync(path.join(out, "assets.json"), JSON.stringify(ledger, null, 1));

  // 3) GPU job folder (optional): the shots that need the video models
  const gpu = gpuShots(plan);
  let gpuReport = null;
  if (flag("--gpu-package") && gpu.length) {
    const gd = path.join(out, "gpu_job"); fs.rmSync(gd, { recursive: true, force: true }); fs.mkdirSync(gd, { recursive: true });
    for (const w of WORKER) { const [src, dst] = w.split(":"); fs.copyFileSync(path.join(ROOT, "render/worker", src), path.join(gd, dst || src)); }
    fs.copyFileSync(path.join(ROOT, "render/qa/audit.py"), path.join(gd, "audit.py"));
    const variants = [], broll = [], blocked = [];
    for (const g of gpu) {
      const img = g.reference_image && fs.existsSync(abs(g.reference_image)) ? g.reference_image : null;
      let imgName = null;
      if (img) { imgName = `ref_${g.scene}${path.extname(img)}`; fs.copyFileSync(abs(img), path.join(gd, imgName)); }
      if (g.kind === "avatar") {
        if (!img) { blocked.push(`${g.scene}: falta la imagen de referencia del personaje`); continue; }
        if (!g.voice?.file || !fs.existsSync(abs(g.voice.file))) { blocked.push(`${g.scene}: falta la voz final de ${g.voice?.who} (la boca se sincroniza con esa grabación)`); continue; }
        const a = `voz_${g.scene}.wav`; sh("ffmpeg", ["-v", "error", "-y", "-i", abs(g.voice.file), "-ac", "1", "-ar", "48000", path.join(gd, a)], "voz GPU");
        variants.push({ name: g.scene, image: imgName, audio: a, prompt: g.prompt, resolution: plan.gpu?.resolution || "720p", ref_img_index: 10, mask_frame_range: 0 });
      } else {
        // continuity between b-roll shots of the same people: the first one is text-to-video, the next ones start
        // from its first frame (image-to-video), so the same face, clothes and set carry over
        const who = (plan.scenes.find((s) => s.id === g.scene)?.characters || []).join("+");
        const first = !imgName && who ? broll.find((b) => b._who === who && !b.image && !b.image_from) : null;
        broll.push({ name: g.scene, prompt: g.prompt, image: imgName, image_from: first ? first.name : undefined, _who: who, seconds: g.seconds, width: plan.format === "9:16" ? 480 : 832, height: plan.format === "9:16" ? 832 : 480, seed: 7 });
      }
    }
    for (const b of broll) delete b._who;
    const first = variants[0];
    const job = { job_id: `${id}-gpu`, engine: "longcat", image: first?.image || null, audio: first?.audio || null, audio_hq: first?.audio || null, brand: false, variants, broll, variant_d: false };
    fs.writeFileSync(path.join(gd, "job.json"), JSON.stringify(job, null, 1));
    gpuReport = { folder: gd, avatar: variants.length, broll: broll.length, blocked };
    log(`paquete GPU: ${variants.length} planos de avatar, ${broll.length} de ambiente${blocked.length ? `; bloqueados: ${blocked.join("; ")}` : ""}`);
  }

  // 4) render (draft when anything is provisional)
  const provisional = ledger.filter((x) => x.source === "provisional");
  const spec = planToSpec(plan, assets);
  fs.writeFileSync(path.join(out, "spec.json"), JSON.stringify(spec, null, 1));
  let video = null, info = null, review = null;
  if (!flag("--no-render")) {
    const { renderVideo } = await import("./render-video.mjs");
    video = path.join(out, `${id}${provisional.length ? "_BORRADOR" : ""}.mp4`);
    info = await renderVideo(spec, video, { base, log, mode: provisional.length ? "preview" : "comercial" });
    if (info?.out && info.out !== video) video = info.out;  // the engine renames an export that its gate did not approve
    // 5) measured review
    const rj = path.join(out, "05_revision.json");
    spawnSync("python3", [path.join(HERE, "review.py"), video, path.join(out, "plan.json"), "--json", rj, "--asr", arg("--asr", "small")], { stdio: ["ignore", "inherit", "inherit"] });
    review = fs.existsSync(rj) ? JSON.parse(fs.readFileSync(rj, "utf8")) : null;
    if (review) fs.writeFileSync(path.join(out, "05_revision.md"), [`# Revisión técnica — ${path.basename(video)}`, "", `Veredicto: **${review.verdict}**`, "", "| Revisión | Resultado | Detalle |", "|---|---|---|",
      ...review.checks.map((c) => `| ${c.check} | ${c.verdict} | ${c.msg.replace(/\|/g, "/")} |`), "",
      ...(provisional.length ? ["**Este veredicto es técnico, no una aprobación:** el video tiene recursos provisionales (ver assets.json) y no corresponde todavía a la escena pedida.", ""] : []),
      "La sincronía labial solo se mide en planos de avatar renderizados en GPU (SyncNet por ventanas); en este borrador no hay boca que medir."].join("\n") + "\n");
  }

  // 6) summary for the user
  const md = [`# ${plan.title}`, "", `**Estado:** ${video ? (provisional.length ? "borrador para revisar guion, ritmo y escenas (tiene recursos provisionales)" : "versión para revisión final") : "plan y recursos (sin render)"}`,
    video ? `**Video:** ${path.basename(video)} · ${review ? `${review.dur.toFixed(1)} s · revisión ${review.verdict}` : ""}` : "", "",
    "## Lo que se creó", "- Brief, guion, escenas con encuadre/luz/cámara/audio, biblia de continuidad (01–04).", ...ledger.map((x) => `- ${x.asset}: **${x.source}**${x.file ? ` (${x.file})` : ""}${x.note ? ` — ${x.note}` : ""}`),
    "", "## Supuestos", ...(plan.brief.assumptions || []).map((a) => `- ${a}`),
    "", "## Avisos del plan", ...(v.warnings.length ? v.warnings.map((w) => `- ${w}`) : ["- Ninguno."]),
    ...(review ? ["", "## Revisión medida", ...review.checks.map((c) => `- ${c.check}: **${c.verdict}** — ${c.msg}`)] : []),
    "", "## Planos que necesitan GPU", ...(gpu.length ? gpu.map((g) => `- ${g.scene}: ${g.kind === "avatar" ? `avatar (${g.voice?.who}) con sincronía labial` : "ambiente/acción"} · ${g.seconds} s`) : ["- Ninguno."]),
    ...(gpuReport ? ["", `Paquete listo en \`gpu_job/\`: ${gpuReport.avatar} de avatar, ${gpuReport.broll} de ambiente.`, ...gpuReport.blocked.map((b) => `- Bloqueado: ${b}`)] : []),
    "", "## Lo que necesita tu participación", ...[
      ...(provisional.some((x) => x.asset.startsWith("voz")) ? ["Voz final de cada personaje que habla (grabación o la voz aprobada); el borrador usa una voz provisional."] : []),
      ...(provisional.some((x) => x.asset.startsWith("ambiente")) ? ["Autorizar el render en GPU de ambientes y planos (o enviar fotos reales de los lugares)."] : []),
      ...(plan.brief.questions || []),
    ].map((x) => `- ${x}`)].filter((x) => x !== "").join("\n");
  fs.writeFileSync(path.join(out, "RESUMEN.md"), md + "\n");
  console.log(JSON.stringify({ out, video, verdict: review?.verdict || null, provisional: provisional.length, gpu: gpuReport }));
}

main().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
