"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MIC_EVENT, detectWake, loadWakeSetting, retryDelay, saveWakeSetting } from "../../lib/axira-wake-word.mjs";
import { unlockSpeech } from "./AxiraLive";
import "./hey-axira.css";

type Rec = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  start(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type Engine = "idle" | "waiting" | "blocked" | "unsupported";
type Status = "off" | "starting" | "waiting" | "paused" | "blocked" | "unsupported";

/**
 * Botón «Hey Axira». Encendido, deja el micrófono esperando la frase mientras el CRM esté abierto
 * (aunque se esté usando otra ventana). La preferencia se recuerda en este equipo: al volver a abrir el CRM
 * sigue encendido. Al oír la frase llama a onWake con lo que se dijo después.
 */
export default function HeyAxira({ onWake, paused = false, showSwitch = true }: { onWake: (question: string) => void; paused?: boolean; showSwitch?: boolean }) {
  const [on, setOn] = useState(false);
  const [engine, setStatus] = useState<Engine>("idle");
  const [busy, setBusy] = useState(0);
  const recRef = useRef<Rec | null>(null);
  const wantRef = useRef(false);
  const failsRef = useRef(0);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onWakeRef = useRef(onWake);
  useEffect(() => { onWakeRef.current = onWake; });

  // Preferencia guardada (se lee después de montar para no romper el render del servidor).
  useEffect(() => { const t = setTimeout(() => { if (loadWakeSetting(window.localStorage)) setOn(true); }, 0); return () => clearTimeout(t); }, []);

  useEffect(() => {
    const onMic = (e: Event) => setBusy(n => Math.max(0, n + ((e as CustomEvent).detail === "busy" ? 1 : -1)));
    window.addEventListener(MIC_EVENT, onMic);
    return () => window.removeEventListener(MIC_EVENT, onMic);
  }, []);

  const halt = useCallback(() => {
    wantRef.current = false;
    if (retryRef.current) { clearTimeout(retryRef.current); retryRef.current = null; }
    const rec = recRef.current;
    recRef.current = null;
    if (rec) { rec.onend = null; rec.onresult = null; rec.onerror = null; try { rec.abort(); } catch { /* ignore */ } }
  }, []);

  const begin = useCallback(() => {
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) { setStatus("unsupported"); return; }
    halt();
    wantRef.current = true;
    const start = () => {
      if (!wantRef.current) return;
      const rec = new Ctor();
      rec.lang = "es-US"; rec.interimResults = true; rec.continuous = true; rec.maxAlternatives = 1;
      const startedAt = Date.now();
      let heard = false;
      rec.onresult = (e) => {
        heard = true;
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          // Se espera el resultado final: así, si dijiste la pregunta de corrido, llega completa.
          if (!r.isFinal) continue;
          const hit = detectWake(r[0].transcript);
          if (!hit.woke) continue;
          failsRef.current = 0;
          halt();
          setStatus("idle");
          onWakeRef.current(hit.rest);
          return;
        }
      };
      rec.onerror = (e) => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture") {
          wantRef.current = false; setStatus("blocked");
        }
      };
      rec.onend = () => {
        if (recRef.current !== rec) return;
        recRef.current = null;
        if (!wantRef.current) return;
        // El navegador cierra el micrófono cada cierto tiempo: se vuelve a abrir. Si se cierra enseguida y sin oír nada, se espera más cada vez.
        failsRef.current = !heard && Date.now() - startedAt < 1500 ? failsRef.current + 1 : 0;
        retryRef.current = setTimeout(start, failsRef.current ? retryDelay(failsRef.current) : 150);
      };
      recRef.current = rec;
      try { rec.start(); setStatus("waiting"); } catch { failsRef.current += 1; retryRef.current = setTimeout(start, retryDelay(failsRef.current)); }
    };
    start();
  }, [halt]);

  // Escucha solo si está encendido y nadie más usa el micrófono (Axira en vivo, Habla con tu CRM).
  useEffect(() => {
    if (!on || paused || busy > 0 || engine === "blocked") { halt(); return; }
    const t = setTimeout(begin, 400);
    return () => clearTimeout(t);
  }, [on, paused, busy, engine === "blocked", begin, halt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Al volver a la pestaña, si el navegador había apagado el micrófono, se vuelve a abrir.
  useEffect(() => {
    if (!on) return;
    const wake = () => { if (document.visibilityState === "visible" && !recRef.current && !paused && busy === 0 && engine !== "blocked") begin(); };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    return () => { document.removeEventListener("visibilitychange", wake); window.removeEventListener("focus", wake); };
  }, [on, paused, busy, engine, begin]);

  useEffect(() => () => halt(), [halt]);

  const toggle = () => {
    const next = !on;
    if (next) unlockSpeech(); // este toque deja que Axira pueda hablar cuando la llames
    saveWakeSetting(window.localStorage, next);
    setOn(next);
    if (engine === "blocked") setStatus("idle");
  };

  // Lo que se muestra sale del interruptor, de quién usa el micrófono y de lo que respondió el navegador.
  const status: Status =
    engine === "unsupported" ? "unsupported"
    : !on ? "off"
    : engine === "blocked" ? "blocked"
    : paused || busy > 0 ? "paused"
    : engine === "waiting" ? "waiting" : "starting";

  const note =
    status === "waiting" ? "Di «Hey Axira» cuando la necesites."
    : status === "starting" ? "Abriendo el micrófono…"
    : status === "paused" ? "En pausa mientras hablas con Axira."
    : status === "blocked" ? "El navegador no dio permiso al micrófono. Permítelo en el candado de la barra de direcciones y vuelve a encenderlo."
    : status === "unsupported" ? "Este navegador no puede escuchar la frase. Usa Chrome, Edge o Safari."
    : "Enciéndelo y llama a Axira con la voz, sin tocar nada.";

  return (
    <>
      {showSwitch && <div className="hey-axira" data-status={status}>
        <div className="hey-axira-copy">
          <strong>«Hey Axira»</strong>
          <span>{note}</span>
        </div>
        <div className="axira-ch-ctl">
          <button type="button" role="switch" aria-checked={on} aria-label="Activar con «Hey Axira»" className="axira-switch" onClick={toggle}><i /></button>
          <span className="axira-ch-state" data-on={on}>{on ? "ENCENDIDO" : "APAGADO"}</span>
        </div>
      </div>}
      {on && status === "waiting" && (
        <button type="button" className="hey-axira-pill" onClick={toggle} title="Apagar «Hey Axira»">
          <i aria-hidden="true" /> Esperando «Hey Axira» · Apagar
        </button>
      )}
    </>
  );
}
