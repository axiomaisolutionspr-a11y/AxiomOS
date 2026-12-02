// Axira Avatar Engine — renderer for "photo viseme" avatars.
//
// The face is ONE real photo. Only a small lips+jaw patch is replaced by real mouth photos of the
// same person (aligned on eyes/nose offline, see tools/avatar-builder). The nose, eyes, hair and
// clothes are never redrawn, so they cannot deform. Shapes are cross-blended with critically
// damped smoothing so the mouth glides instead of jumping. Head motion is a tiny whole-image
// transform, independent of the audio.

import type { AvatarManifest, AvatarParams, RenderStats } from "./types";

type Sampler = () => Record<string, number>;

export class PhotoVisemeRenderer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private imgs: Record<string, HTMLImageElement> = {};
  private base: HTMLImageElement | null = null;
  private weights: Record<string, number> = { rest: 1 };
  private raf = 0;
  private last = 0;
  private fpsAvg = 60;
  private phase = Math.random() * 1000;
  private sampler: Sampler = () => ({ rest: 1 });
  private onLevel: ((v: number) => void) | null = null;
  stats: RenderStats = { fps: 0, frameMs: 0 };
  ready = false;

  constructor(private manifest: AvatarManifest, private dir: string, private params: AvatarParams, private openness: Record<string, number>) {}

  setParams(p: AvatarParams) { this.params = p; }
  setSampler(fn: Sampler) { this.sampler = fn; }
  setLevelListener(fn: ((v: number) => void) | null) { this.onLevel = fn; }

  async load(): Promise<void> {
    const load = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image(); im.decoding = "async"; im.onload = () => resolve(im); im.onerror = () => reject(new Error(src)); im.src = this.dir + src;
    });
    this.base = await load(this.manifest.base);
    const entries = await Promise.all(Object.entries(this.manifest.visemes).map(async ([k, v]) => [k, await load(v)] as const));
    this.imgs = Object.fromEntries(entries);
    this.ready = true;
  }

  attach(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const q = this.params.quality;
    canvas.width = Math.round(this.manifest.w * q);
    canvas.height = Math.round(this.manifest.h * q);
    this.ctx = canvas.getContext("2d", { alpha: false });
    if (this.ctx) this.ctx.imageSmoothingQuality = "high";
    cancelAnimationFrame(this.raf);
    this.last = performance.now();
    const loop = (now: number) => { this.raf = requestAnimationFrame(loop); this.frame(now); };
    this.raf = requestAnimationFrame(loop);
  }

  detach() { cancelAnimationFrame(this.raf); this.canvas = null; this.ctx = null; }

  private frame(now: number) {
    const dt = Math.min(100, now - this.last); this.last = now;
    if (dt > 0) { this.fpsAvg = this.fpsAvg * 0.92 + (1000 / dt) * 0.08; this.stats.fps = Math.round(this.fpsAvg); this.stats.frameMs = Math.round(dt * 10) / 10; }
    const ctx = this.ctx, c = this.canvas;
    if (!ctx || !c || !this.ready || !this.base) return;
    const p = this.params;

    // 1) target weights from the lip-sync clock, scaled by intensity / max opening
    // Disabled in calibration: still photo, relaxed mouth, no motion.
    const target: Record<string, number> = p.enabled ? { ...this.sampler() } : { rest: 1 };
    if (target.a) { const cut = target.a * (1 - p.maxOpen); target.a -= cut; target.half = (target.half || 0) + cut; }
    let speech = 0;
    for (const k of Object.keys(target)) if (k !== "rest") { target[k] *= p.intensity; speech += target[k]; }
    target.rest = Math.max(0, 1 - speech);

    // 2) critically damped smoothing per shape (open faster than close, like real lips)
    const keys = new Set([...Object.keys(target), ...Object.keys(this.weights)]);
    let level = 0;
    for (const k of keys) {
      const cur = this.weights[k] || 0, tgt = target[k] || 0;
      const tau = tgt > cur ? p.attackMs : p.releaseMs;
      const next = cur + (tgt - cur) * (1 - Math.exp(-dt / Math.max(1, tau)));
      if (next < 0.002 && tgt === 0) delete this.weights[k]; else this.weights[k] = next;
      level += (this.openness[k] || 0) * (this.weights[k] || 0);
    }
    this.onLevel?.(Math.min(1, level));

    // 3) draw: whole photo with subtle head motion, then the mouth patch blend
    const q = p.quality, W = c.width, H = c.height;
    const tsec = (now + this.phase) / 1000, m = p.enabled ? p.headMotion : 0;
    const dx = m * (1.1 * Math.sin(tsec * 0.53) + 0.6 * Math.sin(tsec * 1.31)) * q;
    const dy = m * (0.8 * Math.sin(tsec * 0.41 + 1.2) + 0.4 * Math.sin(tsec * 1.07)) * q;
    const rot = m * 0.0035 * Math.sin(tsec * 0.37 + 0.5);
    const zoom = 1.012; // hides edges while moving
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.translate(W / 2 + dx, H / 2 + dy); ctx.rotate(rot); ctx.scale(zoom * q, zoom * q); ctx.translate(-this.manifest.w / 2, -this.manifest.h / 2);
    ctx.globalAlpha = 1;
    ctx.drawImage(this.base, 0, 0);
    const [rx, ry, rw, rh] = this.manifest.mouthRegion;
    // incremental weighted average: alpha_k = w_k / (sum of weights drawn so far)
    // Photos of different mouth shapes cannot be averaged freely: a 50/50 mix of a closed mouth and a
    // smile shows teeth "through" the lips (double exposure). So only the two strongest shapes are
    // drawn and the mix is sharpened (w^4), which keeps every in-between moment short.
    const top = Object.entries(this.weights).filter(([k, w]) => w > 0.004 && this.imgs[k]).sort((a, b) => b[1] - a[1]).slice(0, 2);
    const sharp = top.map(([k, w]) => [k, Math.pow(w, 4)] as [string, number]);
    const sum = sharp.reduce((t, [, w]) => t + w, 0) || 1;
    const order = sharp.map(([k, w]) => [k, w / sum] as [string, number]);
    let acc = 0;
    for (const [k, w] of order) {
      acc += w;
      ctx.globalAlpha = acc > 0 ? Math.min(1, w / acc) : 1;
      ctx.drawImage(this.imgs[k], rx, ry, rw, rh);
    }
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (p.debug) {
      ctx.fillStyle = "rgba(0,0,0,.55)"; ctx.fillRect(6, 6, 150, 34);
      ctx.fillStyle = "#7fffb0"; ctx.font = "12px monospace";
      ctx.fillText(`${this.stats.fps} fps ${this.stats.frameMs}ms`, 12, 20);
      ctx.fillText(order.slice(0, 2).map(([k, w]) => `${k}:${w.toFixed(2)}`).join(" "), 12, 34);
    }
  }

  /** Snapshot of the current shape weights (for tests and the calibration panel). */
  currentWeights() { return { ...this.weights }; }
}
