"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { OPENNESS, VISEMES, textToVisemes, timeAtChar, timelineDuration, visemeAt } from "../../lib/axira-visemes.mjs";

/** visemes=false: a still photo (no mouth frames); the voice level still drives the live ring. */
export type FaceSet = { base: string; dir: string; w: number; h: number; region: [number, number, number, number]; visemes?: boolean; focus?: string };
/** Primera Axira (con boca animada a partir de un video). Se guarda para poder volver a ella. */
export const AXIRA_FACE_V1: FaceSet = { base: "/axira/face/base.jpg", dir: "/axira/face/", w: 480, h: 576, region: [117, 138, 156, 212] };
/** Axira actual (d1_sutil_s2, creada el 6-dic-2026). Sus formas de boca salen de la misma foto:
 *  scripts/axira-mouth-frames.py public/axira/face/axira-v2.jpg public/axira/face/v2/ */
export const AXIRA_FACE: FaceSet = { base: "/axira/face/axira-v2.jpg", dir: "/axira/face/v2/", w: 480, h: 576, region: [150, 330, 184, 144], focus: "50% 52%" };

export type AxiraFaceHandle = {
  /** A new sentence started playing in the speech engine. */
  start: (text: string, lang: "es" | "en", rate: number) => void;
  /** The speech engine reached the word that starts at `charIndex`. */
  boundary: (charIndex: number) => void;
  /** The sentence finished. */
  end: () => void;
  /** Stop and close the mouth. */
  stop: () => void;
};

type Tl = ReturnType<typeof textToVisemes>;
const SPEED_KEY = "axira-lipsync-speed";
const BLEND_MS = 55;

/** Axira's face drawn on a canvas: a real photo whose mouth changes shape with each sound she says. */
const AxiraFace = forwardRef<AxiraFaceHandle, { face?: FaceSet; className?: string; onLevel?: (v: number) => void; alt: string }>(
  function AxiraFace({ face = AXIRA_FACE, className, onLevel, alt }, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const imgs = useRef<Record<string, HTMLImageElement>>({});
    const run = useRef({ tl: [] as Tl, t0: 0, startAt: 0, words: 0, offset: 0, speed: 1, active: false, ended: true, from: "rest", to: "rest", changedAt: 0, learned: 1 });
    const levelCb = useRef(onLevel);
    useEffect(() => { levelCb.current = onLevel; }, [onLevel]);

    useEffect(() => {
      try { const s = Number(localStorage.getItem(SPEED_KEY)); if (s > 0.5 && s < 2) run.current.learned = s; } catch { /* ignore */ }
      const load = (key: string, src: string) => { const im = new Image(); im.decoding = "async"; im.src = src; imgs.current[key] = im; };
      load("base", face.base);
      if (face.visemes !== false) for (const v of VISEMES) load(v, `${face.dir}${v}.jpg`);
    }, [face]);

    useEffect(() => {
      let raf = 0;
      const [rx, ry, rw, rh] = face.region;
      const draw = () => {
        raf = requestAnimationFrame(draw);
        const c = canvasRef.current; const ctx = c?.getContext("2d");
        const base = imgs.current.base;
        if (!c || !ctx || !base?.complete || !base.naturalWidth) return;
        const r = run.current;
        const now = performance.now();
        let want = "rest";
        if (r.active) {
          const pos = r.offset + (now - r.t0) * r.speed;
          const total = timelineDuration(r.tl);
          if (pos < total) want = visemeAt(r.tl, pos);
          else if (!r.ended) want = Math.floor(now / 140) % 3 === 0 ? "e" : "slight"; // voice still going: keep talking softly
        }
        if (want !== r.to) { r.from = r.to; r.to = want; r.changedAt = now; }
        const k = Math.min(1, (now - r.changedAt) / BLEND_MS);
        ctx.globalAlpha = 1;
        ctx.drawImage(base, 0, 0, face.w, face.h);
        const a = face.visemes === false ? undefined : imgs.current[r.from], b = face.visemes === false ? undefined : imgs.current[r.to];
        if (a?.complete && a.naturalWidth && k < 1) ctx.drawImage(a, rx, ry, rw, rh);
        if (b?.complete && b.naturalWidth) { ctx.globalAlpha = k < 1 ? k : 1; ctx.drawImage(b, rx, ry, rw, rh); ctx.globalAlpha = 1; }
        levelCb.current?.((OPENNESS as Record<string, number>)[r.to] ?? 0);
      };
      raf = requestAnimationFrame(draw);
      return () => cancelAnimationFrame(raf);
    }, [face]);

    useImperativeHandle(ref, () => ({
      start(text, lang, rate) {
        const r = run.current;
        r.tl = textToVisemes(text, lang);
        r.t0 = performance.now(); r.startAt = r.t0; r.words = 0; r.offset = 0; r.speed = r.learned * (rate || 1); r.active = true; r.ended = false;
      },
      boundary(charIndex) {
        const r = run.current;
        if (!r.active) return;
        const now = performance.now();
        const target = timeAtChar(r.tl, charIndex);
        const elapsed = now - r.startAt;
        const rate = r.speed / r.learned || 1;
        if (elapsed > 400 && target > 200) {
          const measured = target / elapsed / rate;
          if (measured > 0.5 && measured < 2.2) { r.learned = r.learned * 0.75 + measured * 0.25; r.speed = r.learned * rate; }
        }
        r.words++;
        r.offset = target; r.t0 = now; // jump to the word the voice is saying right now
      },
      end() {
        const r = run.current;
        // Voices without word events: learn how fast this voice really talks from the whole sentence.
        const total = performance.now() - r.startAt;
        if (r.active && r.words === 0 && total > 700) {
          const measured = timelineDuration(r.tl) / total / ((r.speed / r.learned) || 1);
          if (measured > 0.5 && measured < 2.2) r.learned = r.learned * 0.6 + measured * 0.4;
        }
        try { localStorage.setItem(SPEED_KEY, r.learned.toFixed(3)); } catch { /* ignore */ }
        r.active = false; r.ended = true;
      },
      stop() { const r = run.current; r.active = false; r.ended = true; },
    }), []);

    return <canvas ref={canvasRef} className={className} width={face.w} height={face.h} role="img" aria-label={alt} style={face.focus ? { objectPosition: face.focus } : undefined} />;
  },
);

export default AxiraFace;
