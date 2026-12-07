#!/usr/bin/env node
// Before/after video: the same audio rendered with v1 (production), v2 (estimated clock) and the
// new audio-clock engine, side by side, plus a slow-motion copy.
//   node tools/avatar-video/compare.mjs --audio voz.wav --script "..." --lang es --out cmp/precio
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { parseArgs, render } from "./render.mjs";

const a = parseArgs(process.argv.slice(2));
const panels = [
  ["v1", "ANTES - v1 en produccion"],
  ["estimado", "v2 - reloj estimado"],
  ["audio", "NUEVO - reloj del audio"],
];
const files = [];
for (const [engine, label] of panels) {
  const raw = `${a.out}_${engine}.mp4`;
  await render({ ...a, engine, format: "raw", raw, label, logo: false, subs: false, out: `${a.out}_${engine}` });
  files.push(raw);
}
const args = ["-v", "error", "-y"];
for (const f of files) args.push("-i", f);
args.push("-filter_complex", `[0:v][1:v][2:v]hstack=3[v]`, "-map", "[v]", "-map", "2:a", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", `${a.out}_antes_despues.mp4`);
let r = spawnSync("ffmpeg", args, { stdio: "inherit" });
if (r.status) process.exit(r.status);
r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", `${a.out}_antes_despues.mp4`, "-filter_complex", "[0:v]setpts=4*PTS[v];[0:a]atempo=0.5,atempo=0.5[a]", "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", `${a.out}_antes_despues_camara_lenta.mp4`], { stdio: "inherit" });
for (const f of files) fs.rmSync(f, { force: true });
console.log("Listo:", `${a.out}_antes_despues.mp4`, `${a.out}_antes_despues_camara_lenta.mp4`);
