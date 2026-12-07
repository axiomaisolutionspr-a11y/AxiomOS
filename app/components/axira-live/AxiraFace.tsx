"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { OPENNESS, VISEMES, textToVisemes, timeAtChar, timelineDuration, visemeAt } from "../../lib/axira-visemes.mjs";

/** visemes=false: a still photo (no mouth frames); the voice level still drives the live ring.
 *  video: a real clip of Axira talking (muted loop) that plays while she speaks; `base` is her resting frame. */
export type FaceSet = { base: string; dir: string; w: number; h: number; region: [number, number, number, number]; visemes?: boolean; focus?: string; video?: string;
  /** Zona de los ojos con la foto del parpadeo (`${dir}blink.jpg`). */
  blink?: [number, number, number, number];
  /** Movimiento leve de cabeza (vaivén, respiración y asentir al hablar). */
  motion?: boolean };
/** Primera Axira (con boca animada a partir de un video). Se guarda para poder volver a ella. */
export const AXIRA_FACE_V1: FaceSet = { base: "/axira/face/base.jpg", dir: "/axira/face/", w: 480, h: 576, region: [117, 138, 156, 212] };
/** Axira 2 (6-dic-2026): video real hablando (LongCat, carpeta «axira2_hablando_logo» en Drive), recortado a 480x576
 *  sin audio. Empieza y termina con la boca cerrada, así el bucle casi no se nota. */
export const AXIRA_FACE_VIDEO: FaceSet = { base: "/axira/v2/reposo.jpg", video: "/axira/v2/hablando.mp4", dir: "", w: 480, h: 576, region: [0, 0, 0, 0], visemes: false, focus: "50% 21%" };
/** Axira 2 en vivo (7-dic-2026): sus bocas y su parpadeo REALES, sacados del video de Axira 2 con
 *  scripts/axira2-visemes.py. La boca cambia con cada sonido que dice la voz, palabra por palabra. */
export const AXIRA_FACE: FaceSet = { base: "/axira/face/v3/base.jpg", dir: "/axira/face/v3/", w: 600, h: 720, region: [215, 250, 175, 182],
  blink: [205, 165, 201, 99], motion: true, focus: "50% 30%" };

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
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const imgs = useRef<Record<string, HTMLImageElement>>({});
    const run = useRef({ tl: [] as Tl, t0: 0, startAt: 0, words: 0, offset: 0, speed: 1, active: false, ended: true, from: "rest", to: "rest", changedAt: 0, learned: 1 });
    const levelCb = useRef(onLevel);
    useEffect(() => { levelCb.current = onLevel; }, [onLevel]);

    useEffect(() => {
      try { const s = Number(localStorage.getItem(SPEED_KEY)); if (s > 0.5 && s < 2) run.current.learned = s; } catch { /* ignore */ }
      const load = (key: string, src: string) => { const im = new Image(); im.decoding = "async"; im.src = src; imgs.current[key] = im; };
      if (face.video) return;
      load("base", face.base);
      if (face.visemes !== false) for (const v of VISEMES) load(v, `${face.dir}${v}.jpg`);
      if (face.blink) load("blink", `${face.dir}blink.jpg`);
    }, [face]);

    useEffect(() => {
      let raf = 0;
      const [rx, ry, rw, rh] = face.region;
      const mo = { nod: 0, nextBlink: 0 };
      const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const draw = () => {
        raf = requestAnimationFrame(draw);
        const r = run.current;
        const now = performance.now();
        if (face.video) {
          // Video real: corre mientras habla; al callar vuelve al primer cuadro (boca cerrada).
          const v = videoRef.current;
          const talking = r.active && (!r.ended || r.offset + (now - r.t0) * r.speed < timelineDuration(r.tl));
          if (v) {
            if (talking && v.paused) v.play().catch(() => { /* sin permiso para reproducir: queda la foto */ });
            else if (!talking && !v.paused) { v.pause(); v.currentTime = 0; }
          }
          let lv = 0;
          if (talking) { const pos = r.offset + (now - r.t0) * r.speed; lv = (OPENNESS as Record<string, number>)[visemeAt(r.tl, pos)] ?? 0.4; }
          levelCb.current?.(lv);
          return;
        }
        const c = canvasRef.current; const ctx = c?.getContext("2d");
        const base = imgs.current.base;
        if (!c || !ctx || !base?.complete || !base.naturalWidth) return;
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
        const open = (OPENNESS as Record<string, number>)[r.to] ?? 0;
        if (face.motion && !reduced) {
          // Como una persona: se balancea y respira un poco, y asiente apenas mientras habla.
          const t = now / 1000;
          mo.nod += ((r.active ? open : 0) - mo.nod) * 0.08;
          const dx = Math.sin(t * 0.55) * 2.2 + Math.sin(t * 1.63) * 0.7;
          const dy = Math.sin(t * 0.42) * 1.4 + mo.nod * 2.5 + (r.active ? Math.sin(t * 2.3) * 0.6 : 0);
          const rot = Math.sin(t * 0.31) * 0.004 + (r.active ? Math.sin(t * 1.1) * 0.003 : 0);
          const sc = 1.03 + Math.sin(t * 1.15) * 0.002;
          const cx = face.w / 2, cy = face.h * 0.42;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.translate(cx + dx, cy + dy); ctx.rotate(rot); ctx.scale(sc, sc); ctx.translate(-cx, -cy);
        }
        ctx.drawImage(base, 0, 0, face.w, face.h);
        const a = face.visemes === false ? undefined : imgs.current[r.from], b = face.visemes === false ? undefined : imgs.current[r.to];
        if (a?.complete && a.naturalWidth && k < 1) ctx.drawImage(a, rx, ry, rw, rh);
        if (b?.complete && b.naturalWidth) { ctx.globalAlpha = k < 1 ? k : 1; ctx.drawImage(b, rx, ry, rw, rh); ctx.globalAlpha = 1; }
        // Parpadeo natural: cada 2.5–6 s, unos 160 ms (a veces doble).
        const bl = imgs.current.blink;
        if (face.blink && bl?.complete && bl.naturalWidth) {
          if (!mo.nextBlink) mo.nextBlink = now + 1500 + Math.random() * 3000;
          const since = now - mo.nextBlink;
          if (since > 0) {
            const a = since < 60 ? since / 60 : since < 100 ? 1 : since < 170 ? 1 - (since - 100) / 70 : 0;
            if (a > 0) { const [bx, by, bw, bh] = face.blink; ctx.globalAlpha = a; ctx.drawImage(bl, bx, by, bw, bh); ctx.globalAlpha = 1; }
            if (since >= 170) mo.nextBlink = now + (Math.random() < 0.15 ? 180 : 2500 + Math.random() * 3500);
          }
        }
        if (face.motion) ctx.setTransform(1, 0, 0, 1, 0, 0);
        levelCb.current?.(open);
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

    const style = face.focus ? { objectPosition: face.focus } : undefined;
    if (face.video) {
      // WebM (Chrome, Android, Firefox) y MP4 (Safari, iPhone): el navegador usa el primero que puede.
      return <video ref={videoRef} className={className} poster={face.base} muted playsInline loop preload="auto"
        role="img" aria-label={alt} style={style}>
        <source src={face.video.replace(/\.mp4$/, ".webm")} type="video/webm" />
        <source src={face.video} type="video/mp4" />
      </video>;
    }
    return <canvas ref={canvasRef} className={className} width={face.w} height={face.h} role="img" aria-label={alt} style={style} />;
  },
);

export default AxiraFace;
