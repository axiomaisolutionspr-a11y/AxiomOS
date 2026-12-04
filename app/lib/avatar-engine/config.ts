import type { AvatarManifest, AvatarParams } from "./types";

export const DEFAULT_PARAMS: AvatarParams = {
  enabled: true,
  intensity: 0.9,
  maxOpen: 0.85,
  attackMs: 38,
  releaseMs: 55,
  avOffsetMs: 0,
  speechRate: 1,
  headMotion: 0.5,
  chunkChars: 110,
  quality: 1,
  debug: false,
};

const KEY = (id: string) => `avatar-engine:${id}:params`;

/** Defaults ← avatar manifest ← this browser's calibration overrides. */
export function resolveParams(manifest: AvatarManifest | null): AvatarParams {
  let local: Partial<AvatarParams> = {};
  if (manifest && typeof window !== "undefined") {
    try { local = JSON.parse(localStorage.getItem(KEY(manifest.id)) || "{}"); } catch { local = {}; }
  }
  return clampParams({ ...DEFAULT_PARAMS, ...(manifest?.params || {}), ...local });
}

export function saveLocalParams(id: string, p: Partial<AvatarParams>) {
  try { localStorage.setItem(KEY(id), JSON.stringify(p)); } catch { /* storage unavailable */ }
  try { window.dispatchEvent(new CustomEvent("avatar-params", { detail: { id } })); } catch { /* ignore */ }
}

export function clearLocalParams(id: string) {
  try { localStorage.removeItem(KEY(id)); } catch { /* ignore */ }
  try { window.dispatchEvent(new CustomEvent("avatar-params", { detail: { id } })); } catch { /* ignore */ }
}

const clamp = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

export function clampParams(p: AvatarParams): AvatarParams {
  const d = DEFAULT_PARAMS;
  return {
    enabled: p.enabled !== false,
    intensity: clamp(p.intensity, 0.2, 1, d.intensity),
    maxOpen: clamp(p.maxOpen, 0.3, 1, d.maxOpen),
    attackMs: clamp(p.attackMs, 5, 200, d.attackMs),
    releaseMs: clamp(p.releaseMs, 5, 300, d.releaseMs),
    avOffsetMs: clamp(p.avOffsetMs, -300, 300, d.avOffsetMs),
    speechRate: clamp(p.speechRate, 0.7, 1.4, d.speechRate),
    headMotion: clamp(p.headMotion, 0, 1, d.headMotion),
    chunkChars: clamp(p.chunkChars, 40, 240, d.chunkChars),
    quality: clamp(p.quality, 0.5, 1, d.quality),
    debug: !!p.debug,
  };
}

const cache = new Map<string, Promise<AvatarManifest>>();
export function loadManifest(url: string): Promise<AvatarManifest> {
  if (!cache.has(url)) {
    cache.set(url, fetch(url, { cache: "force-cache" }).then(r => {
      if (!r.ok) throw new Error(`manifest ${r.status}`);
      return r.json() as Promise<AvatarManifest>;
    }));
  }
  return cache.get(url)!;
}
