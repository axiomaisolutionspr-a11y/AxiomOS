"use client";

// Axira Avatar Engine — React view. Same handle as the old AxiraFace (start / boundary / end / stop)
// so any voice engine can drive it. Falls back to the still photo when canvas is unavailable,
// the engine is disabled in calibration, or assets fail to load.

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { loadManifest, resolveParams } from "../../lib/avatar-engine/config";
import { LipSyncPlayer } from "../../lib/avatar-engine/lipsync-player";
import { PhotoVisemeRenderer } from "../../lib/avatar-engine/photo-renderer";
import { OPENNESS } from "../../lib/avatar-engine/phonetics.mjs";
import type { AvatarManifest, AvatarParams, Lang, RenderStats, SyncStats, TimedKeys } from "../../lib/avatar-engine/types";

export type AvatarHandle = {
  start: (text: string, lang: Lang, rate: number) => void;
  boundary: (charIndex: number) => void;
  end: () => void;
  stop: () => void;
  setVoice: (key: string) => void;
  /** Audio-clock mode (voices that give exact viseme timing, e.g. Azure). */
  startTimed: (clock: () => number, keys: TimedKeys) => void;
  setTimedKeys: (keys: TimedKeys) => void;
  /** Measurement: drift (ms) of the mouth vs. the word at charIndex. */
  probe: (charIndex: number) => number | null;
  params: () => AvatarParams | null;
  stats: () => { render: RenderStats; sync: SyncStats; weights: Record<string, number> } | null;
  /** The drawing surface (video export records it). */
  canvas: () => HTMLCanvasElement | null;
};

export const AXIRA_AVATAR = "/avatars/axira/";

/** Weak device / reduced motion: lighter render, no head motion. */
function deviceAdjust(p: AvatarParams): AvatarParams {
  if (typeof window === "undefined") return p;
  const out = { ...p };
  try { if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) out.headMotion = 0; } catch { /* ignore */ }
  const cores = navigator.hardwareConcurrency || 4;
  if (cores <= 2) out.quality = Math.min(out.quality, 0.75);
  return out;
}

const AvatarCanvas = forwardRef<AvatarHandle, { dir?: string; className?: string; alt: string; onLevel?: (v: number) => void; paramsOverride?: Partial<AvatarParams> }>(
  function AvatarCanvas({ dir = AXIRA_AVATAR, className, alt, onLevel, paramsOverride }, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const rendererRef = useRef<PhotoVisemeRenderer | null>(null);
    const playerRef = useRef(new LipSyncPlayer());
    const paramsRef = useRef<AvatarParams | null>(null);
    const [manifest, setManifest] = useState<AvatarManifest | null>(null);
    const [mode, setMode] = useState<"loading" | "live" | "still">("loading");
    const levelCb = useRef(onLevel);
    const overrideRef = useRef(paramsOverride);
    useEffect(() => { levelCb.current = onLevel; overrideRef.current = paramsOverride; });

    useEffect(() => {
      let alive = true;
      loadManifest(dir + "manifest.json").then(m => { if (alive) setManifest(m); }).catch(() => { if (alive) setMode("still"); });
      return () => { alive = false; };
    }, [dir]);

    // Build the renderer once the manifest is known.
    useEffect(() => {
      if (!manifest) return;
      const params = deviceAdjust({ ...resolveParams(manifest), ...(overrideRef.current || {}) });
      paramsRef.current = params;
      playerRef.current.offsetMs = params.avOffsetMs;
      const r = new PhotoVisemeRenderer(manifest, dir, params, OPENNESS as Record<string, number>);
      r.setSampler(() => playerRef.current.sample());
      r.setLevelListener(v => levelCb.current?.(v));
      rendererRef.current = r;
      let alive = true;
      r.load().then(() => {
        if (!alive || !canvasRef.current) return;
        if (!canvasRef.current.getContext("2d")) { setMode("still"); return; }
        r.attach(canvasRef.current); setMode("live");
      }).catch(() => { if (alive) setMode("still"); });
      return () => { alive = false; r.detach(); rendererRef.current = null; };
    }, [manifest, dir]);

    // Live calibration: apply parameter changes without reloading.
    useEffect(() => {
      if (!manifest) return;
      const apply = () => {
        const p = deviceAdjust({ ...resolveParams(manifest), ...(overrideRef.current || {}) });
        paramsRef.current = p;
        playerRef.current.offsetMs = p.avOffsetMs;
        rendererRef.current?.setParams(p);
      };
      apply();
      window.addEventListener("avatar-params", apply);
      return () => window.removeEventListener("avatar-params", apply);
    }, [manifest, paramsOverride]);

    useImperativeHandle(ref, () => ({
      start: (text, lang, rate) => playerRef.current.start(text, lang, rate),
      boundary: (i) => playerRef.current.boundary(i),
      end: () => playerRef.current.end(),
      stop: () => playerRef.current.stop(),
      setVoice: (k) => playerRef.current.setVoice(k),
      startTimed: (clock, keys) => playerRef.current.startTimed(keys as never, clock),
      setTimedKeys: (keys) => playerRef.current.setTimedKeys(keys as never),
      probe: (i) => playerRef.current.probe(i),
      params: () => paramsRef.current,
      canvas: () => canvasRef.current,
      stats: () => rendererRef.current ? { render: { ...rendererRef.current.stats }, sync: { ...playerRef.current.stats }, weights: rendererRef.current.currentWeights() } : null,
    }), []);

    const w = manifest?.w || 480, h = manifest?.h || 576;
    return (
      <>
        <canvas ref={canvasRef} className={className} width={w} height={h} role="img" aria-label={alt}
          style={mode === "still" ? { display: "none" } : { backgroundImage: `url(${dir}base.jpg)`, backgroundSize: "cover" }} data-avatar-mode={mode} />
        {mode === "still" && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={dir + (manifest?.base || "base.jpg")} className={className} alt={alt} data-avatar-mode="still" />
        )}
      </>
    );
  },
);

export default AvatarCanvas;
