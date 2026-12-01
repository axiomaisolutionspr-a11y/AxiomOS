"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { pickVoice, speakableText } from "../../lib/axira-voice.mjs";
import "./axira-live.css";

export type AxiraTurn = { role: "user" | "assistant"; text: string };
export type AxiraAsk = (text: string, history: AxiraTurn[], language: "es" | "en") => Promise<{ ok: true; text: string; speech?: string } | { ok: false; error: string }>;
type State = "idle" | "listening" | "thinking" | "speaking";

/* Minimal typing for the Web Speech API (not in the DOM lib of every TS version). */
type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

const COPY = {
  es: {
    live: "EN VIVO", listening: "Te escucho…", thinking: "Pensando…", speaking: "Hablando", idle: "Toca el micrófono y habla",
    placeholder: "O escríbele a Axira…", send: "Enviar", mic: "Hablar con Axira", stop: "Detener", mute: "Silenciar voz", unmute: "Activar voz",
    close: "Cerrar", note: "Axira es una asistente virtual con inteligencia artificial.", noMic: "Tu navegador no permite hablarle; puedes escribirle.",
    micDenied: "Permite el micrófono en tu navegador para hablar con Axira.", heard: "No te escuché bien. Toca el micrófono e intenta otra vez.",
    hands: "Conversación continua",
  },
  en: {
    live: "LIVE", listening: "Listening…", thinking: "Thinking…", speaking: "Speaking", idle: "Tap the mic and talk",
    placeholder: "Or type to Axira…", send: "Send", mic: "Talk to Axira", stop: "Stop", mute: "Mute voice", unmute: "Unmute voice",
    close: "Close", note: "Axira is a virtual assistant powered by artificial intelligence.", noMic: "Your browser can't listen; you can type instead.",
    micDenied: "Allow the microphone in your browser to talk to Axira.", heard: "I didn't catch that. Tap the mic and try again.",
    hands: "Continuous conversation",
  },
} as const;

/** Call from the click that opens Axira: phones only allow speech that starts from a tap. */
export function unlockSpeech() {
  try {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    synth.speak(u);
  } catch { /* ignore */ }
}

function chunks(text: string) {
  const sentences = text.match(/[^.!?…]+[.!?…]*\s*/g) || [text];
  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if ((cur + s).length > 180 && cur) { out.push(cur.trim()); cur = ""; }
    cur += s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export type AxiraMedia = { idle: string; talk?: { mp4: string; webm?: string } };
export const AXIRA_MEDIA: AxiraMedia = { idle: "/axira/axira-idle.jpg", talk: { mp4: "/axira/axira-talk.mp4", webm: "/axira/axira-talk.webm" } };

export default function AxiraLive({ open, onClose, ask, greeting, subtitle, media = AXIRA_MEDIA }: {
  open: boolean; onClose: () => void; ask: AxiraAsk; greeting: { es: string; en: string }; subtitle?: string; media?: AxiraMedia;
}) {
  const [lang, setLang] = useState<"es" | "en">("es");
  const [state, setState] = useState<State>("idle");
  const [turns, setTurns] = useState<AxiraTurn[]>(() => [{ role: "assistant", text: greeting.es }]);
  const [interim, setInterim] = useState("");
  const [notice, setNotice] = useState("");
  const [muted, setMuted] = useState(false);
  const [handsFree, setHandsFree] = useState(true);
  const [draft, setDraft] = useState("");
  const [canListen] = useState(() => {
    if (typeof window === "undefined") return true;
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  });
  const t = COPY[lang];

  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoOk, setVideoOk] = useState(true);
  const logRef = useRef<HTMLDivElement | null>(null);
  const recRef = useRef<Recognition | null>(null);
  const levelRef = useRef(0);
  const speakingRef = useRef(false);
  const viaVoiceRef = useRef(false);
  const turnsRef = useRef<AxiraTurn[]>([]);
  const openRef = useRef(open);
  const greetedRef = useRef(false);
  const stateRef = useRef<State>("idle");
  useEffect(() => { stateRef.current = state; openRef.current = open; turnsRef.current = turns; });

  const setLevel = (v: number) => { levelRef.current = Math.max(levelRef.current, v); };

  // Animation loop: drives the glow, the bars and the subtle "breathing" of Axira.
  useEffect(() => {
    if (!open) return;
    let raf = 0;
    const tick = () => {
      const el = stageRef.current;
      if (speakingRef.current) levelRef.current = Math.max(levelRef.current, 0.25 + Math.random() * 0.25);
      levelRef.current *= 0.88;
      el?.style.setProperty("--axl-level", levelRef.current.toFixed(3));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    const synth = window.speechSynthesis;
    if (synth) { synth.getVoices(); synth.onvoiceschanged = () => synth.getVoices(); }
  }, []);

  // Real video of Axira talking while she speaks; still frame otherwise.
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !open) return;
    if (state === "speaking") { v.play().catch(() => { /* autoplay blocked or interrupted: the still frame stays */ }); }
    else { v.pause(); }
  }, [state, open]);

  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" }); }, [turns, interim]);

  const stopSpeaking = useCallback(() => {
    speakingRef.current = false;
    try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
  }, []);

  const stopListening = useCallback(() => {
    const rec = recRef.current;
    recRef.current = null;
    if (rec) { rec.onend = null; rec.onresult = null; rec.onerror = null; try { rec.abort(); } catch { /* ignore */ } }
  }, []);

  const listenRef = useRef<() => void>(() => {});

  const speak = useCallback((text: string) => {
    const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
    const clean = speakableText(text);
    const done = () => {
      speakingRef.current = false;
      if (!openRef.current) return;
      setState("idle");
      if (handsFree && viaVoiceRef.current && canListen) setTimeout(() => { if (openRef.current && stateRef.current === "idle") listenRef.current(); }, 350);
    };
    if (muted || !synth || !clean) { done(); return; }
    stopSpeaking();
    const voice = pickVoice(synth.getVoices(), lang) as SpeechSynthesisVoice | null;
    const parts = chunks(clean);
    speakingRef.current = true;
    setState("speaking");
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part);
      u.lang = voice?.lang || (lang === "en" ? "en-US" : "es-US");
      if (voice) u.voice = voice;
      u.rate = 1.02; u.pitch = 1.05;
      u.onboundary = () => setLevel(0.9);
      if (i === parts.length - 1) { u.onend = done; u.onerror = done; }
      synth.speak(u);
    });
  }, [lang, muted, handsFree, canListen, stopSpeaking]);

  const send = useCallback(async (text: string, viaVoice: boolean) => {
    const clean = text.trim().slice(0, 900);
    if (!clean || stateRef.current === "thinking") return;
    viaVoiceRef.current = viaVoice;
    stopListening(); stopSpeaking();
    setInterim(""); setNotice("");
    const history = turnsRef.current.slice(-10);
    setTurns(prev => [...prev, { role: "user", text: clean }]);
    setState("thinking");
    let result: Awaited<ReturnType<AxiraAsk>>;
    try { result = await ask(clean, history, lang); } catch { result = { ok: false, error: lang === "en" ? "I couldn't connect. Try again." : "No me pude conectar. Intenta otra vez." }; }
    if (!openRef.current) return;
    if (!result.ok) { setState("idle"); setNotice(result.error); return; }
    setTurns(prev => [...prev, { role: "assistant", text: result.text }]);
    speak(result.speech || result.text);
  }, [ask, lang, speak, stopListening, stopSpeaking]);

  const listen = useCallback(() => {
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) { setNotice(t.noMic); return; }
    stopSpeaking(); stopListening();
    const rec = new Ctor();
    rec.lang = lang === "en" ? "en-US" : "es-US";
    rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    let finalText = "";
    rec.onresult = (e) => {
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript; else live += r[0].transcript;
      }
      setInterim((finalText + " " + live).trim());
      setLevel(0.7);
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") setNotice(t.micDenied);
      else if (e.error === "no-speech") setNotice("");
      else if (e.error !== "aborted") setNotice(t.heard);
    };
    rec.onend = () => {
      recRef.current = null;
      const said = finalText.trim();
      if (said) void send(said, true);
      else { setInterim(""); if (stateRef.current === "listening") setState("idle"); }
    };
    recRef.current = rec;
    setNotice(""); setInterim("");
    setState("listening");
    try { rec.start(); } catch { setState("idle"); }
  }, [lang, send, stopListening, stopSpeaking, t]);
  useEffect(() => { listenRef.current = listen; }, [listen]);

  // Greet once when opened; the click that opened the panel unlocks audio on phones.
  useEffect(() => {
    openRef.current = open;
    if (!open) { stopListening(); stopSpeaking(); return; }
    if (greetedRef.current) return;
    greetedRef.current = true;
    viaVoiceRef.current = false;
    speak(greeting.es);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => { stopListening(); stopSpeaking(); setInterim(""); setState("idle"); onClose(); };

  useEffect(() => () => { stopListening(); stopSpeaking(); }, [stopListening, stopSpeaking]);

  if (!open) return null;

  const status = state === "listening" ? t.listening : state === "thinking" ? t.thinking : state === "speaking" ? t.speaking : t.idle;
  const micAction = () => {
    unlockSpeech();
    if (state === "listening") { const r = recRef.current; if (r) { try { r.stop(); } catch { /* ignore */ } } return; }
    if (state === "speaking") { stopSpeaking(); setState("idle"); return; }
    listen();
  };

  return (
    <div className="axl" role="dialog" aria-label="Axira en vivo" data-state={state}>
      <div className="axl-stage" ref={stageRef}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="axl-photo" src={media.idle} alt="Axira, asistente virtual de AxiomAI" />
        {media.talk && videoOk && (
          <video ref={videoRef} className="axl-video" muted loop playsInline preload="auto" poster={media.idle} aria-hidden="true" onError={() => setVideoOk(false)}>
            {media.talk.webm && <source src={media.talk.webm} type="video/webm" />}
            <source src={media.talk.mp4} type="video/mp4" onError={() => setVideoOk(false)} />
          </video>
        )}
        <span className="axl-holo" aria-hidden="true" />
        <span className="axl-ring" aria-hidden="true" />
        <span className="axl-scan" aria-hidden="true" />
        <div className="axl-top">
          <span className="axl-live"><i />{t.live}</span>
          <div className="axl-tools">
            <button type="button" onClick={() => setLang(lang === "es" ? "en" : "es")} aria-label={lang === "es" ? "Switch to English" : "Cambiar a español"}>{lang === "es" ? "EN" : "ES"}</button>
            <button type="button" onClick={() => { if (!muted) stopSpeaking(); setMuted(!muted); }} aria-pressed={muted} aria-label={muted ? t.unmute : t.mute}>{muted ? "🔇" : "🔊"}</button>
            <button type="button" onClick={close} aria-label={t.close}>✕</button>
          </div>
        </div>
        <div className="axl-name"><strong>Axira</strong><span>{subtitle || "AxiomAI Solutions"}</span></div>
        <div className="axl-bars" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></div>
      </div>

      <div className="axl-body">
        <p className="axl-status" aria-live="polite">{status}</p>
        <div className="axl-log" ref={logRef}>
          {turns.map((m, i) => <p key={i} className={m.role === "user" ? "axl-me" : "axl-her"}>{m.text}</p>)}
          {interim && <p className="axl-me axl-interim">{interim}</p>}
        </div>
        {notice && <p className="axl-notice" role="alert">{notice}</p>}
        <form className="axl-input" onSubmit={e => { e.preventDefault(); const v = draft; setDraft(""); void send(v, false); }}>
          <button type="button" className="axl-mic" onClick={micAction} disabled={state === "thinking" || !canListen} aria-label={state === "listening" || state === "speaking" ? t.stop : t.mic} title={canListen ? t.mic : t.noMic}>
            {state === "listening" || state === "speaking" ? "■" : "🎙"}
          </button>
          <input value={draft} onChange={e => setDraft(e.target.value)} placeholder={t.placeholder} maxLength={900} aria-label={t.placeholder} />
          <button type="submit" className="axl-send" disabled={!draft.trim() || state === "thinking"}>{t.send}</button>
        </form>
        <label className="axl-hands"><input type="checkbox" checked={handsFree} onChange={e => setHandsFree(e.target.checked)} />{t.hands}</label>
        <p className="axl-note">{canListen ? t.note : t.noMic}</p>
      </div>
    </div>
  );
}
