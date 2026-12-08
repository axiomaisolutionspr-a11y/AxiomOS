"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { OPENNESS, VISEMES, textToVisemes, timeAtChar, timelineDuration, visemeAt } from "../../lib/axira-visemes.mjs";

/** visemes=false: a still photo (no mouth frames); the voice level still drives the live ring.
 *  video: a real clip of Axira talking (muted loop) that plays while she speaks; `base` is her resting frame. */
export type FaceSet = { base: string; dir: string; w: number; h: number; region: [number, number, number, number]; visemes?: boolean; focus?: string; video?: string; rig?: string };
/** Rig (Video Rewrite): a muted idle loop gives head, hair and blinks; for every frame `poses` holds the affine
 *  [a,b,c,d,e,f] that maps the reference face onto that frame, so the mouth image for each sound sits exactly on her face. */
type Rig = { w: number; h: number; fps: number; frames: number; poses: number[][]; patches: Record<string, [number, number, number, number]> };
/** Primera Axira (con boca animada a partir de un video). Se guarda para poder volver a ella. */
export const AXIRA_FACE_V1: FaceSet = { base: "/axira/face/base.jpg", dir: "/axira/face/", w: 480, h: 576, region: [117, 138, 156, 212] };
/** Axira 2 (8-dic-2026): bucle vivo (cabeza, pelo, parpadeo) sacado del video LongCat «axira2_hablando_logo» solo con
 *  cuadros de boca cerrada, y 10 bocas reales del mismo video (una por sonido), alineadas cuadro a cuadro con MediaPipe. */
export const AXIRA_FACE: FaceSet = { base: "/axira/v2/reposo.jpg", video: "/axira/v2/vivo.mp4", rig: "/axira/v2/rig.json", dir: "/axira/v2/boca/", w: 480, h: 576, region: [0, 0, 0, 0], focus: "50% 21%" };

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
    const rig = useRef<Rig | null>(null);
    const mediaTime = useRef(0);
    const run = useRef({ tl: [] as Tl, t0: 0, startAt: 0, words: 0, offset: 0, speed: 1, active: false, ended: true, from: "rest", to: "rest", changedAt: 0, learned: 1 });
    const levelCb = useRef(onLevel);
    useEffect(() => { levelCb.current = onLevel; }, [onLevel]);

    useEffect(() => {
      try { const s = Number(localStorage.getItem(SPEED_KEY)); if (s > 0.5 && s < 2) run.current.learned = s; } catch { /* ignore */ }
      const load = (key: string, src: string) => { const im = new Image(); im.decoding = "async"; im.src = src; imgs.current[key] = im; };
      load("base", face.base);
      if (face.rig) {
        let alive = true;
        fetch(face.rig).then(r => r.json()).then((j: Rig) => { if (alive) rig.current = j; }).catch(() => { /* sin rig: queda la foto */ });
        for (const v of VISEMES) load(v, `${face.dir}${v}.webp`);
        return () => { alive = false; };
      }
      if (face.video) return;
      if (face.visemes !== false) for (const v of VISEMES) load(v, `${face.dir}${v}.jpg`);
    }, [face]);

    useEffect(() => {
      let raf = 0;
      const [rx, ry, rw, rh] = face.region;
      const draw = () => {
        raf = requestAnimationFrame(draw);
        const r = run.current;
        const now = performance.now();
        if (face.rig) {
          const c = canvasRef.current; const ctx = c?.getContext("2d"); const v = videoRef.current; const R = rig.current;
          if (!c || !ctx) return;
          let want = "rest";
          if (r.active) {
            const pos = r.offset + (now - r.t0) * r.speed;
            if (pos < timelineDuration(r.tl)) want = visemeAt(r.tl, pos);
            else if (!r.ended) want = Math.floor(now / 140) % 3 === 0 ? "e" : "slight";
          }
          if (want !== r.to) { r.from = r.to; r.to = want; r.changedAt = now; }
          const k = Math.min(1, (now - r.changedAt) / BLEND_MS);
          // Base: el cuadro actual del bucle vivo (o la foto de reposo si el video aún no corre).
          let frame = 0;
          ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
          if (v && v.readyState >= 2 && R) {
            if (v.paused) v.play().catch(() => { /* ahorro de batería: queda quieta pero habla igual */ });
            const t = mediaTime.current || v.currentTime;
            frame = Math.round(t * R.fps) % R.frames;
            ctx.drawImage(v, 0, 0, face.w, face.h);
          } else {
            const base = imgs.current.base;
            if (!base?.complete || !base.naturalWidth) return;
            ctx.drawImage(base, 0, 0, face.w, face.h);
          }
          if (R) {
            const [pa, pb, pc, pd, pe, pf] = R.poses[frame] ?? R.poses[0];
            const sx = face.w / R.w, sy = face.h / R.h;
            ctx.setTransform(pa * sx, pb * sy, pc * sx, pd * sy, pe * sx, pf * sy);
            const put = (name: string, alpha: number) => {
              const im = imgs.current[name]; const box = R.patches[name];
              if (!im?.complete || !im.naturalWidth || !box) return;
              ctx.globalAlpha = alpha; ctx.drawImage(im, box[0], box[1], box[2], box[3]);
            };
            if (k < 1) put(r.from, 1);
            put(r.to, k);
            ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
          }
          levelCb.current?.((OPENNESS as Record<string, number>)[r.to] ?? 0);
          return;
        }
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

    // Cuadro exacto que se está mostrando (más preciso que currentTime) para que la boca no tiemble.
    useEffect(() => {
      const v = videoRef.current as (HTMLVideoElement & { requestVideoFrameCallback?: (cb: (n: number, m: { mediaTime: number }) => void) => number; cancelVideoFrameCallback?: (h: number) => void }) | null;
      if (!face.rig || !v?.requestVideoFrameCallback) return;
      let h = 0;
      const tick = (_n: number, m: { mediaTime: number }) => { mediaTime.current = m.mediaTime; h = v.requestVideoFrameCallback!(tick); };
      h = v.requestVideoFrameCallback(tick);
      return () => v.cancelVideoFrameCallback?.(h);
    }, [face]);

    const style = face.focus ? { objectPosition: face.focus } : undefined;
    if (face.rig && face.video) {
      return <>
        <canvas ref={canvasRef} className={className} width={face.w} height={face.h} role="img" aria-label={alt} style={style} />
        <video ref={videoRef} muted playsInline loop autoPlay preload="auto" aria-hidden="true" tabIndex={-1}
          style={{ position: "absolute", left: 0, top: 0, width: 2, height: 2, opacity: 0, pointerEvents: "none" }}>
          <source src={face.video.replace(/\.mp4$/, ".webm")} type="video/webm" />
          <source src={face.video} type="video/mp4" />
        </video>
      </>;
    }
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
