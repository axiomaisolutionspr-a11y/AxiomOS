"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { timeAtChar, textToVisemes, timelineDuration } from "../../lib/axira-visemes.mjs";
import { mouthTrack, openness, pickMouths, planFromAudio, targetsFromPlan } from "../../lib/axira-live-face.mjs";
import type { AxiraVideo7Handle } from "./AxiraVideo7";

/**
 * Axira 2.0 (v7) EN VIVO, como una videollamada (9-dic-2026):
 * - Su foto de reposo (labios cerrados de verdad) + una boca REAL de su video v7 en cada cuadro, escogida para
 *   cada sonido de lo que dice (biblioteca: public/axira/live/v7, hecha con tools/avatar-live).
 * - m, b y p cierran los labios con los labios cerrados de la foto, en el instante del cierre.
 * - Con la voz del servidor (su voz clonada) la boca se calcula del AUDIO: silencios, sílabas y texto.
 *   Con la voz del navegador sigue las palabras que el navegador va diciendo.
 * - Parpadea con sus párpados reales, respira, asiente al hablar y, mientras le hablas, escucha y asiente.
 * - El saludo sigue siendo el video v7 tal cual, con su voz aprobada.
 */
export const AXIRA_LIVE_V7 = {
  dir: "/axira/live/v7/",
  greeting: "/axira/v7/saludo.mp4",
  greetingText: "Hola, soy Axira, la asistente de AxiomAI. ¿Sabías que puedo contestar tus llamadas a cualquier hora?",
};

type Lib = {
  w: number; h: number; fps: number; cell: [number, number]; cols: number; region: [number, number, number, number];
  blink: [number, number, number, number]; features: string[]; targets: Record<string, number[]>;
  frames: { f: number[]; v: string; src?: number; still?: boolean }[];
};
type Track = { frames: number[]; fps: number };

export type AxiraLiveFaceHandle = Omit<AxiraVideo7Handle, "playClip" | "listening"> & {
  /** Mientras la persona habla: Axira escucha (asiente de vez en cuando). */
  listening: (on: boolean) => void;
};

const load = (src: string) => new Promise<HTMLImageElement>((ok, bad) => { const im = new Image(); im.decoding = "async"; im.onload = () => ok(im); im.onerror = bad; im.src = src; });

const AxiraLiveFace = forwardRef<AxiraLiveFaceHandle, { className?: string; onLevel?: (v: number) => void; alt: string }>(
  function AxiraLiveFace({ className, onLevel, alt }, ref) {
    const boxRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const greetRef = useRef<HTMLVideoElement | null>(null);
    const assets = useRef<{ lib: Lib; base: HTMLImageElement; atlas: HTMLImageElement; mask: HTMLImageElement; blink: HTMLImageElement; half: HTMLImageElement; bmask: HTMLImageElement } | null>(null);
    // Qué está diciendo: pista de bocas + reloj (audio del servidor o tiempo de la voz del navegador).
    const run = useRef({ track: null as Track | null, audio: null as HTMLMediaElement | null, t0: 0, offset: 0, speed: 1, text: "", lang: "es" as "es" | "en", active: false, listening: false });
    const levelCb = useRef(onLevel);
    useEffect(() => { levelCb.current = onLevel; }, [onLevel]);

    useEffect(() => {
      let alive = true;
      const d = AXIRA_LIVE_V7.dir;
      (async () => {
        try {
          const lib = await (await fetch(`${d}lib.json`)).json() as Lib;
          const [base, atlas, mask, blink, half, bmask] = await Promise.all(
            ["reposo.jpg", "atlas.jpg", "mask.png", "blink.jpg", "blink_half.jpg", "blink_mask.png"].map(f => load(d + f)));
          if (alive) assets.current = { lib, base, atlas, mask, blink, half, bmask };
        } catch { /* sin biblioteca: queda la foto */ }
      })();
      return () => { alive = false; };
    }, []);

    // Dibujo: foto + boca real del cuadro actual (con fundido al siguiente) + parpadeo + movimiento leve.
    useEffect(() => {
      let raf = 0;
      const off = document.createElement("canvas"), oc = off.getContext("2d");
      const eoff = document.createElement("canvas"), ec = eoff.getContext("2d");
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const mo = { nod: 0, nextBlink: performance.now() + 1800, nextListenNod: 0, listenNod: 0 };
      const cellTo = (ctx: CanvasRenderingContext2D, j: number, alpha: number) => {
        const a = assets.current!; const [x, y, w, h] = a.lib.region; const [cw, ch] = a.lib.cell;
        if (!oc) return;
        if (off.width !== cw) { off.width = cw; off.height = ch; }
        oc.globalCompositeOperation = "copy";
        oc.drawImage(a.atlas, (j % a.lib.cols) * cw, Math.floor(j / a.lib.cols) * ch, cw, ch, 0, 0, cw, ch);
        oc.globalCompositeOperation = "destination-in";
        oc.drawImage(a.mask, 0, 0, cw, ch);
        ctx.globalAlpha = alpha; ctx.drawImage(off, x, y, w, h); ctx.globalAlpha = 1;
      };
      const eyesTo = (ctx: CanvasRenderingContext2D, im: HTMLImageElement, alpha: number) => {
        const a = assets.current!; const [x, y, w, h] = a.lib.blink;
        if (!ec) return;
        if (eoff.width !== w) { eoff.width = w; eoff.height = h; }
        ec.globalCompositeOperation = "copy"; ec.drawImage(im, 0, 0, w, h);
        ec.globalCompositeOperation = "destination-in"; ec.drawImage(a.bmask, 0, 0, w, h);
        ctx.globalAlpha = alpha; ctx.drawImage(eoff, x, y, w, h); ctx.globalAlpha = 1;
      };
      const draw = () => {
        raf = requestAnimationFrame(draw);
        const a = assets.current, c = canvasRef.current, ctx = c?.getContext("2d");
        if (!a || !c || !ctx) return;
        if (c.width !== a.lib.w) { c.width = a.lib.w; c.height = a.lib.h; }
        const r = run.current, now = performance.now();
        // Posición en la pista (segundos).
        let pos = -1;
        if (r.active && r.track) {
          pos = r.audio ? r.audio.currentTime : r.offset + (now - r.t0) / 1000 * r.speed;
          if (r.audio && (r.audio.paused || r.audio.ended)) pos = r.audio.ended ? -1 : pos;
        }
        const fr = r.track?.frames;
        let j = 0, k = 0, frac = 0;
        if (fr && pos >= 0) { const fp = pos * (r.track!.fps || 25); const i = Math.floor(fp); frac = fp - i; j = fr[Math.min(i, fr.length - 1)] ?? 0; k = fr[Math.min(i + 1, fr.length - 1)] ?? j; if (i >= fr.length) { j = 0; k = 0; } }
        const open = openness(a.lib, j);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (!reduced) {
          const t = now / 1000;
          mo.nod += ((pos >= 0 ? open : 0) - mo.nod) * 0.08;
          // Escuchando: asiente despacio cada 2–4 s.
          if (r.listening && now > mo.nextListenNod) { mo.listenNod = now; mo.nextListenNod = now + 2000 + Math.random() * 2000; }
          const ln = r.listening ? Math.max(0, Math.sin(Math.min(1, (now - mo.listenNod) / 650) * Math.PI)) : 0;
          const dx = Math.sin(t * 0.55) * 1.8 + Math.sin(t * 1.63) * 0.5;
          const dy = Math.sin(t * 0.42) * 1.2 + mo.nod * 2.2 + ln * 5 + (pos >= 0 ? Math.sin(t * 2.3) * 0.5 : 0);
          const rot = Math.sin(t * 0.31) * 0.004 + (pos >= 0 ? Math.sin(t * 1.1) * 0.003 : 0) + (r.listening ? 0.012 : 0);
          const cx = a.lib.w / 2, cy = a.lib.h * 0.45;
          ctx.translate(cx + dx, cy + dy); ctx.rotate(rot); ctx.scale(1.04, 1.04); ctx.translate(-cx, -cy);
        }
        ctx.drawImage(a.base, 0, 0, a.lib.w, a.lib.h);
        if (j !== 0) cellTo(ctx, j, 1);
        if (k !== j && frac > 0.5) cellTo(ctx, k, Math.min(1, (frac - 0.5) * 2));     // fundido corto al siguiente
        // Parpadeo real: medio, cerrado, medio (~170 ms), cada 2.5–6 s, a veces doble.
        const since = now - mo.nextBlink;
        if (since > 0) {
          if (since < 50) eyesTo(ctx, a.half, since / 50);
          else if (since < 120) eyesTo(ctx, a.blink, 1);
          else if (since < 190) eyesTo(ctx, a.half, 1 - (since - 120) / 70);
          else mo.nextBlink = now + (Math.random() < 0.15 ? 220 : 2500 + Math.random() * 3500);
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const g = greetRef.current;
        levelCb.current?.(pos >= 0 ? open : g && !g.paused && !g.ended ? 0.4 + 0.3 * Math.abs(Math.sin(now / 140)) : 0);
      };
      raf = requestAnimationFrame(draw);
      return () => cancelAnimationFrame(raf);
    }, []);

    /** Pista para la voz del navegador: solo el texto, a la velocidad que va diciendo. */
    const textTrack = (text: string, lang: "es" | "en", rate: number): Track | null => {
      const a = assets.current; if (!a) return null;
      const dur = timelineDuration(textToVisemes(text, lang)) / 1000 / (rate || 1);
      const plan = planFromAudio(text, [[0, dur]], lang);
      return { fps: 25, frames: pickMouths(a.lib, targetsFromPlan(plan, a.lib, dur + 0.3)) };
    };

    useImperativeHandle(ref, () => ({
      start(text, lang, rate) {
        const r = run.current;
        r.text = text; r.lang = lang; r.audio = null; r.track = textTrack(text, lang, rate); r.t0 = performance.now(); r.offset = 0; r.speed = 1; r.active = true;
      },
      boundary(charIndex) {
        // La voz del navegador dice en qué palabra va: la boca salta a esa palabra.
        const r = run.current; if (!r.active || r.audio) return;
        const at = timeAtChar(textToVisemes(r.text, r.lang), charIndex) / 1000;
        r.offset = at; r.t0 = performance.now();
      },
      end() { const r = run.current; if (!r.audio) r.active = false; },
      stop() {
        const r = run.current; r.active = false; r.audio = null; r.track = null;
        const g = greetRef.current; if (g) { g.pause(); g.style.opacity = "0"; }
      },
      follow(audio, text?: string) {
        // Voz del servidor (su voz clonada): la boca sale del AUDIO + el texto.
        const r = run.current, a = assets.current;
        r.audio = audio; r.active = true; r.track = null;
        if (!a || !text) return;
        const src = audio.currentSrc || (audio as HTMLAudioElement).src;
        void (async () => {
          try {
            const buf = await (await fetch(src)).arrayBuffer();
            const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            const ac = new AC();
            const pcm = (await ac.decodeAudioData(buf)).getChannelData(0);
            const tr = mouthTrack(a.lib, text, pcm, ac.sampleRate, r.lang);
            void ac.close();
            if (r.audio === audio) r.track = { fps: tr.fps, frames: tr.frames };
          } catch { if (r.audio === audio) r.track = textTrack(text, r.lang, 1); }
        })();
        audio.addEventListener("ended", () => { if (r.audio === audio) { r.active = false; r.audio = null; } }, { once: true });
      },
      playGreeting(video) {
        const box = boxRef.current; if (!box) return;
        greetRef.current = video;
        video.className = className || "";
        video.setAttribute("playsinline", "");
        video.style.opacity = "1"; video.style.transition = "opacity .25s ease";
        box.appendChild(video);
        if (video.paused && !video.ended) video.play().catch(() => { /* el panel cae a la voz */ });
        video.addEventListener("ended", () => { video.style.opacity = "0"; }, { once: true });
      },
      listening(on) { run.current.listening = on; },
    }), [className]);

    return (
      <div ref={boxRef} className="axl-v7" role="img" aria-label={alt}>
        <canvas ref={canvasRef} className={className} width={640} height={580} />
      </div>
    );
  },
);

export default AxiraLiveFace;
