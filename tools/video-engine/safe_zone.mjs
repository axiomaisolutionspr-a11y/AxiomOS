// AxiomAI Video Engine — safe-zone check on the REAL rendered text (rules 24/26 of docs/video-engine/CURRICULO_VIDEO_IA.md).
//
// The text layer (the same ASS script the final render burns in, without background decorations) is drawn by
// libass over black at 4 frames per second, and every pixel of text is compared with the zones each platform covers
// with its own interface (buttons, caption, profile). Measuring the rendered pixels — not estimating text width —
// catches long words, big fonts and animations that end in the wrong place.
//
// Zones for a 1080×1920 vertical frame (scaled to the real size). Type: F = published by the platform,
// P = third party measuring the platform's template, C = our convention (adjustable).
//   tiktok      top 240, bottom 660, left 120, right 120, plus a 180-px button column on the right that goes
//               up 1080 px from the bottom (P: ManyPixels, measured on TikTok's In-Feed template)
//   tiktok-ad   same, bottom 1014 (worst case: 4-line ad caption) (P: ManyPixels)
//   reels       top 14 %, bottom 35 %, sides 6 % (P: Billo, Meta ads)
//   shorts / whatsapp  no primary source found → the union of TikTok and Reels (C)
//   youtube / web (16:9)  5 % on every side (C; SMPTE title-safe pending verification)
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { buildASS } from "../../app/lib/video-engine/ass.mjs";

const V = { w: 1080, h: 1920 };
const TIKTOK = { top: 240, bottom: 660, left: 120, right: 120, column: { w: 180, up: 1080 }, src: "P" };
const REELS = { top: 0.14 * V.h, bottom: 0.35 * V.h, left: 0.06 * V.w, right: 0.06 * V.w, src: "P" };
const UNION = { top: Math.max(TIKTOK.top, REELS.top), bottom: Math.max(TIKTOK.bottom, REELS.bottom), left: Math.max(TIKTOK.left, REELS.left), right: Math.max(TIKTOK.right, REELS.right), column: TIKTOK.column, src: "C" };
export const SAFE_ZONES = {
  tiktok: TIKTOK, "tiktok-ad": { ...TIKTOK, bottom: 1014 }, reels: REELS, shorts: UNION, whatsapp: UNION,
  youtube: { pct: 0.05, src: "C" }, web: { pct: 0.05, src: "C" },
};

/** Rectangles (in real pixels) where text must not be, for this destination and frame size. */
export function forbidden(dest, w, h) {
  const z = SAFE_ZONES[dest] || (h > w ? UNION : { pct: 0.05 });
  if (z.pct) { const mx = w * z.pct, my = h * z.pct; return [[0, 0, w, my, "arriba"], [0, h - my, w, h, "abajo"], [0, 0, mx, h, "izquierda"], [w - mx, 0, w, h, "derecha"]]; }
  const sx = w / V.w, sy = h / V.h;
  const r = [[0, 0, w, z.top * sy, "arriba"], [0, h - z.bottom * sy, w, h, "abajo"], [0, 0, z.left * sx, h, "izquierda"], [w - z.right * sx, 0, w, h, "derecha"]];
  if (z.column) r.push([w - z.column.w * sx, h - z.column.up * sy, w, h, "botones a la derecha"]);
  return r;
}

/**
 * spec: normalized spec with scenes already timed (start/end/words). Returns { checked, issues: [{t, zone, px}] , dest }.
 * Uses a 1/4-size render for speed (text edges are still found within ±4 px of the full frame).
 */
export function checkSafeZones(spec, total, { fontsDir, workDir, fps = 4, scale = 4 } = {}) {
  const dest = spec.destination || (spec.h > spec.w ? "shorts" : "web");
  const assFile = path.join(workDir, "zona_segura.ass");
  fs.writeFileSync(assFile, buildASS(spec, spec.scenes.map((s) => ({ ...s, decor: false }))));
  const w = Math.round(spec.w / scale / 2) * 2, h = Math.round(spec.h / scale / 2) * 2;
  const r = spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `color=black:s=${spec.w}x${spec.h}:r=${fps}:d=${total.toFixed(3)}`,
    "-vf", `subtitles=filename='${assFile}'${fontsDir ? `:fontsdir='${fontsDir}'` : ""},scale=${w}:${h}:flags=area,format=gray`, "-f", "rawvideo", "-"],
    { maxBuffer: 1 << 30 });
  if (r.status !== 0) return { dest, checked: false, error: String(r.stderr).slice(-300), issues: [] };
  const buf = r.stdout, n = Math.floor(buf.length / (w * h));
  const rects = forbidden(dest, spec.w, spec.h).map(([x0, y0, x1, y1, name]) => [Math.floor(x0 / scale), Math.floor(y0 / scale), Math.ceil(x1 / scale), Math.ceil(y1 / scale), name]);
  const hits = new Map(); // zone → { first, last, maxPx }
  for (let f = 0; f < n; f++) {
    const off = f * w * h;
    for (const [x0, y0, x1, y1, name] of rects) {
      let c = 0;
      for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) if (buf[off + y * w + x] > 60) c++;
      if (c > 3) { const e = hits.get(name) || { first: f / fps, last: f / fps, maxPx: 0 }; e.last = f / fps; e.maxPx = Math.max(e.maxPx, c * scale * scale); hits.set(name, e); }
    }
  }
  const issues = [...hits.entries()].map(([zone, e]) => ({ zone, from_s: +e.first.toFixed(2), to_s: +e.last.toFixed(2), px: e.maxPx }));
  return { dest, source: (SAFE_ZONES[dest] || {}).src || "C", checked: true, frames: n, issues };
}
