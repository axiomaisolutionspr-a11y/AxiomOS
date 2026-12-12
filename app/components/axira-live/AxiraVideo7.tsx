"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { AxiraFaceHandle } from "./AxiraFace";
import { ESCUCHA } from "../../lib/axira-respuestas.mjs";

/**
 * Axira 2.0 (v7) en la web con su VIDEO REAL, sin boca sintética (decisión de Rolando, 7-dic-2026).
 * - Saludo: el video v7 tal cual, con su voz aprobada (public/axira/v7/saludo.mp4).
 * - Respuestas: el mismo video sin sonido en bucle (ida y vuelta, sin salto) mientras habla; al callar se
 *   funde a su foto de reposo con la boca cerrada.
 * - Respuestas libres con `escucha` (web pública, 12-dic-2026, pedido de Rolando): en vez del video que mueve la
 *   boca diciendo OTRA cosa, se ve su video tranquilo (r0: boca cerrada, asiente). Una boca que no coincide con
 *   la voz se nota mucho más que una boca casi quieta. Las respuestas grabadas siguen con su boca real.
 */
export const AXIRA_V7 = {
  dir: "/axira/v7/",
  base: "/axira/v7/reposo.jpg",
  greeting: "/axira/v7/saludo.mp4",
  talk: "/axira/v7/hablando.mp4",
  greetingText: "Hola, soy Axira, la asistente de AxiomAI. ¿Sabías que puedo contestar tus llamadas a cualquier hora?",
};

export type AxiraVideo7Handle = AxiraFaceHandle & {
  /** Muestra y deja sonar el video del saludo (ya empezado en el toque que abrió el panel). */
  playGreeting: (video: HTMLVideoElement) => void;
  /** Voz del servidor: habla mientras suena ese audio. */
  follow: (audio: HTMLAudioElement, text?: string) => void;
  /** Respuesta grabada (video con su voz). Devuelve el video que suena, o null si el navegador no lo deja sonar. */
  playClip: (src: string, onFail: () => void) => HTMLVideoElement | null;
  /** Mientras escucha: su video de escucha (r0) en bucle, sin sonido. */
  listening: (on: boolean) => void;
};

const AxiraVideo7 = forwardRef<AxiraVideo7Handle, { className?: string; onLevel?: (v: number) => void; alt: string; escucha?: boolean }>(
  function AxiraVideo7({ className, onLevel, alt, escucha = false }, ref) {
    const listenRef = useRef<HTMLVideoElement | null>(null);
    const boxRef = useRef<HTMLDivElement | null>(null);
    const talkRef = useRef<HTMLVideoElement | null>(null);
    const greetRef = useRef<HTMLVideoElement | null>(null);
    const talking = useRef(false);
    const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const levelCb = useRef(onLevel);
    useEffect(() => { levelCb.current = onLevel; }, [onLevel]);

    // Nivel de voz para las barras y el brillo del panel.
    useEffect(() => {
      let raf = 0;
      const tick = () => {
        raf = requestAnimationFrame(tick);
        const g = greetRef.current;
        const on = talking.current || Boolean(g && !g.paused && !g.ended);
        const t = performance.now() / 1000;
        levelCb.current?.(on ? 0.45 + 0.35 * Math.abs(Math.sin(t * 7.3) * Math.sin(t * 3.1)) : 0);
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }, []);

    const show = (el: HTMLVideoElement | null, on: boolean) => { if (el) el.style.opacity = on ? "1" : "0"; };

    // Video que se ve mientras suena una respuesta libre (ver arriba).
    const freeVideo = () => (escucha && listenRef.current) || talkRef.current;

    const talkOn = () => {
      if (stopTimer.current) { clearTimeout(stopTimer.current); stopTimer.current = null; }
      talking.current = true;
      const v = freeVideo();
      if (!v) return;
      show(v, true);
      if (v.paused) v.play().catch(() => { /* sin permiso: queda la foto */ });
    };
    const talkOff = (delay = 220) => {
      // Una pausa corta entre frases no apaga el video (no parpadea entre una oración y la otra).
      if (stopTimer.current) clearTimeout(stopTimer.current);
      stopTimer.current = setTimeout(() => {
        talking.current = false;
        const v = freeVideo();
        show(v, false);
        setTimeout(() => { if (!talking.current && v && !v.paused && v.style.opacity === "0") v.pause(); }, 260);
      }, delay);
    };

    // (el saludo lo detiene el panel al cerrarse; aquí no, porque en desarrollo React desmonta y monta de nuevo)
    useEffect(() => () => { if (stopTimer.current) clearTimeout(stopTimer.current); }, []);

    useImperativeHandle(ref, () => ({
      start() { talkOn(); },
      boundary() { /* el video no sigue palabra por palabra */ },
      end() { talkOff(); },
      stop() {
        talkOff(0);
        const g = greetRef.current;
        if (g) { g.pause(); show(g, false); }
      },
      listening(on) {
        const l = listenRef.current;
        if (!l) return;
        if (!on && talking.current) return; // ya lo está usando una respuesta libre
        show(l, on);
        if (on) { l.currentTime = 0; l.play().catch(() => { /* queda la foto */ }); }
        else setTimeout(() => { if (l.style.opacity === "0") l.pause(); }, 260);
      },
      playClip(src, onFail) {
        const box = boxRef.current;
        if (!box) return null;
        talkOff(0);
        // Se reusa el MISMO video del saludo: el teléfono lo desbloqueó con el toque que abrió el panel, y un
        // video nuevo creado después (sin toque, p. ej. al terminar de oír por el micrófono) no puede sonar;
        // entonces caía a la voz del navegador con el video v7 y la boca no coordinaba (11-dic-2026).
        const v = greetRef.current ?? document.createElement("video");
        if (v === greetRef.current) { v.pause(); show(v, false); }
        else {
          v.className = className || "";
          v.setAttribute("playsinline", "");
          box.appendChild(v);
          greetRef.current = v;
        }
        v.preload = "auto";
        v.style.opacity = "0";
        v.src = src;
        // Se muestra cuando ya tiene el primer cuadro (no parpadea en negro).
        v.addEventListener("playing", () => show(v, true), { once: true });
        v.addEventListener("ended", () => { show(v, false); }, { once: true });
        v.play().catch(() => { show(v, false); onFail(); });
        return v;
      },
      follow(audio) {
        talkOn();
        audio.addEventListener("ended", () => talkOff(0), { once: true });
        audio.addEventListener("pause", () => talkOff(), { once: true });
      },
      playGreeting(video) {
        const box = boxRef.current;
        if (!box) return;
        greetRef.current = video;
        video.className = className || "";
        video.setAttribute("playsinline", "");
        video.style.opacity = "1";
        box.appendChild(video);
        if (video.paused && !video.ended) video.play().catch(() => { /* el panel cae a la voz del navegador */ });
        video.addEventListener("ended", () => { show(video, false); }, { once: true });
      },
    }), [className, escucha]); // eslint-disable-line react-hooks/exhaustive-deps

    return (
      <div ref={boxRef} className="axl-v7" role="img" aria-label={alt}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={className} src={escucha ? ESCUCHA.base : AXIRA_V7.base} alt="" />
        {escucha && <video ref={listenRef} className={className} src={ESCUCHA.video} muted playsInline loop preload="auto" style={{ opacity: 0 }} />}
        <video ref={talkRef} className={className} src={AXIRA_V7.talk} muted playsInline loop preload="auto" style={{ opacity: 0 }} />
      </div>
    );
  },
);

export default AxiraVideo7;
