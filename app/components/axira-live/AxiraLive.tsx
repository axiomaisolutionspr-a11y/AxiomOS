"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { pickVoice, speakableText } from "../../lib/axira-voice.mjs";
import { END_OF_TURN_MS, shouldBargeIn, userTranscript } from "../../lib/axira-turn-taking.mjs";
import { WAKE_IDLE_CLOSE_MS, WAKE_REPLY, claimMic, isGoodbye } from "../../lib/axira-wake-word.mjs";
import AxiraFace, { AXIRA_FACE, type AxiraFaceHandle, type FaceSet } from "./AxiraFace";
import "./axira-live.css";

/** Llamada con «Hey Axira»: id distinto en cada llamada y lo que se dijo después de la frase. */
export type AxiraWake = { id: number; question: string };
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

export default function AxiraLive({ open, onClose, ask, greeting, subtitle, face = AXIRA_FACE, wake = null }: {
  open: boolean; onClose: () => void; ask: AxiraAsk; greeting: { es: string; en: string }; subtitle?: string; face?: FaceSet; wake?: AxiraWake | null;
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
  const faceRef = useRef<AxiraFaceHandle | null>(null);
  const mouthRef = useRef(0);
  const logRef = useRef<HTMLDivElement | null>(null);
  const recRef = useRef<Recognition | null>(null);
  const levelRef = useRef(0);
  const speakingRef = useRef(false);
  const viaVoiceRef = useRef(false);
  const turnsRef = useRef<AxiraTurn[]>([]);
  const openRef = useRef(open);
  const greetedRef = useRef(false);
  const stateRef = useRef<State>("idle");
  // Turnos por voz: el micrófono sigue abierto mientras Axira habla para poder interrumpirla.
  const spokenRef = useRef("");            // lo que Axira dice (o acaba de decir), para no confundir su voz con la tuya
  const spokeUntilRef = useRef(0);         // hasta cuándo puede llegar eco de su voz al micrófono
  const segsRef = useRef<Array<{ text: string; echo: boolean; nearSpeech: boolean }>>([]);
  const committedRef = useRef("");         // lo que dijiste en reconocimientos anteriores del mismo turno
  const silenceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionRef = useRef(false);        // escuchando de forma continua (no solo un turno)
  const wakeSeenRef = useRef(0);           // última llamada con «Hey Axira» ya atendida
  const byWakeRef = useRef(false);         // abierta con la voz: se despide y se cierra sola
  const closeRef = useRef<() => void>(() => {});
  useEffect(() => { stateRef.current = state; openRef.current = open; turnsRef.current = turns; });

  const setLevel = (v: number) => { levelRef.current = Math.max(levelRef.current, v); };

  // Animation loop: drives the glow, the bars and the subtle "breathing" of Axira.
  useEffect(() => {
    if (!open) return;
    let raf = 0;
    const tick = () => {
      const el = stageRef.current;
      if (speakingRef.current) levelRef.current = Math.max(levelRef.current, mouthRef.current);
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

  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" }); }, [turns, interim]);

  const stopSpeaking = useCallback(() => {
    speakingRef.current = false;
    faceRef.current?.stop();
    try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
  }, []);

  const stopListening = useCallback(() => {
    sessionRef.current = false;
    if (silenceRef.current) { clearTimeout(silenceRef.current); silenceRef.current = null; }
    segsRef.current = []; committedRef.current = "";
    const rec = recRef.current;
    recRef.current = null;
    if (rec) { rec.onend = null; rec.onresult = null; rec.onerror = null; try { rec.abort(); } catch { /* ignore */ } }
  }, []);

  const listenRef = useRef<(opts?: { keepSpeaking?: boolean }) => void>(() => {});

  const speak = useCallback((text: string) => {
    const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
    const clean = speakableText(text);
    const converse = handsFree && viaVoiceRef.current && canListen;
    const done = () => {
      speakingRef.current = false;
      spokeUntilRef.current = Date.now() + 1500;
      if (!openRef.current) return;
      // En conversación continua el micrófono ya está abierto: se pasa directo a escuchar, sin perder tus primeras palabras.
      if (converse) { if (recRef.current) setState("listening"); else listenRef.current(); }
      else setState("idle");
    };
    if (muted || !synth || !clean) { done(); return; }
    stopSpeaking();
    spokenRef.current = clean;
    const voice = pickVoice(synth.getVoices(), lang) as SpeechSynthesisVoice | null;
    const parts = chunks(clean);
    speakingRef.current = true;
    setState("speaking");
    if (converse && !recRef.current) listenRef.current({ keepSpeaking: true });
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part);
      u.lang = voice?.lang || (lang === "en" ? "en-US" : "es-US");
      if (voice) u.voice = voice;
      u.rate = 1.02; u.pitch = 1.05;
      // Lip sync: the mouth follows the text of this sentence and re-aligns on every word the voice reaches.
      u.onstart = () => faceRef.current?.start(part, lang, u.rate);
      u.onboundary = (e) => { if (!e.name || e.name === "word") faceRef.current?.boundary(e.charIndex); };
      const finish = () => { faceRef.current?.end(); if (i === parts.length - 1) done(); };
      u.onend = finish; u.onerror = finish;
      try { synth.speak(u); } catch { finish(); }
    });
  }, [lang, muted, handsFree, canListen, stopSpeaking]);

  // Axira dice algo por su cuenta (p. ej. «Sí, dime» al llamarla): se escribe y se habla.
  const announce = useCallback((text: string) => {
    setTurns(prev => [...prev, { role: "assistant", text }]);
    speak(text);
  }, [speak]);

  const send = useCallback(async (text: string, viaVoice: boolean) => {
    const clean = text.trim().slice(0, 900);
    if (!clean || stateRef.current === "thinking") return;
    viaVoiceRef.current = viaVoice;
    stopListening(); stopSpeaking();
    setInterim(""); setNotice("");
    if (byWakeRef.current && isGoodbye(clean)) {
      // «Gracias, eso es todo»: se despide y vuelve a esperar «Hey Axira».
      const bye = lang === "en" ? "You're welcome." : "Con gusto.";
      setTurns(prev => [...prev, { role: "user", text: clean }, { role: "assistant", text: bye }]);
      viaVoiceRef.current = false;
      speak(bye);
      setTimeout(() => { if (openRef.current) closeRef.current(); }, 1600);
      return;
    }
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

  const listen = useCallback((opts: { keepSpeaking?: boolean } = {}) => {
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) { setNotice(t.noMic); return; }
    if (!opts.keepSpeaking) stopSpeaking();
    stopListening();
    sessionRef.current = true;

    const heardNow = () => [committedRef.current, userTranscript(segsRef.current)].filter(Boolean).join(" ").trim();
    const finish = () => {
      if (silenceRef.current) { clearTimeout(silenceRef.current); silenceRef.current = null; }
      const said = heardNow();
      if (said) void send(said, true);
    };

    const start = () => {
      const rec = new Ctor();
      rec.lang = lang === "en" ? "en-US" : "es-US";
      // Continuo: una pausa corta a mitad de la frase ya no corta lo que dices; el fin de turno lo decide el silencio.
      rec.interimResults = true; rec.continuous = true; rec.maxAlternatives = 1;
      segsRef.current = [];
      rec.onresult = (e) => {
        const now = Date.now();
        const speaking = speakingRef.current;
        for (let i = 0; i < e.results.length; i++) {
          const text = e.results[i][0].transcript;
          const prev = segsRef.current[i];
          // Lo que empezó mientras Axira hablaba (o justo después) se compara con lo que ella dijo: si es su voz, se ignora.
          const nearSpeech = prev ? prev.nearSpeech : (speaking || now < spokeUntilRef.current);
          const echo = nearSpeech ? !shouldBargeIn(text, spokenRef.current) : false;
          segsRef.current[i] = { text, echo, nearSpeech };
        }
        const said = heardNow();
        if (!said) return;
        if (speakingRef.current) { stopSpeaking(); viaVoiceRef.current = true; }
        setState("listening");
        setInterim(said);
        setLevel(0.7);
        if (silenceRef.current) clearTimeout(silenceRef.current);
        silenceRef.current = setTimeout(finish, END_OF_TURN_MS);
      };
      rec.onerror = (e) => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") { sessionRef.current = false; setNotice(t.micDenied); }
        else if (e.error !== "no-speech" && e.error !== "aborted") setNotice(t.heard);
      };
      rec.onend = () => {
        if (recRef.current !== rec) return;
        recRef.current = null;
        // El navegador corta el reconocimiento cada cierto tiempo: se guarda lo oído y se vuelve a abrir.
        committedRef.current = heardNow();
        segsRef.current = [];
        if (sessionRef.current && openRef.current && stateRef.current !== "thinking") { try { start(); return; } catch { /* sigue abajo */ } }
        if (committedRef.current) finish();
        else if (stateRef.current === "listening") setState("idle");
      };
      recRef.current = rec;
      rec.start();
    };

    setNotice(""); setInterim("");
    if (!opts.keepSpeaking) setState("listening");
    try { start(); } catch { sessionRef.current = false; if (!opts.keepSpeaking) setState("idle"); }
  }, [lang, send, stopListening, stopSpeaking, t]);
  useEffect(() => { listenRef.current = listen; }, [listen]);

  // Greet once when opened; the click that opened the panel unlocks audio on phones.
  useEffect(() => {
    openRef.current = open;
    if (!open) { stopListening(); stopSpeaking(); return; }
    if (wake && wake.id === wakeSeenRef.current) return; // esta llamada ya se atendió
    if (wake) {
      // Llamada con «Hey Axira»: contesta como en el carro y se queda escuchando.
      wakeSeenRef.current = wake.id;
      greetedRef.current = true;
      byWakeRef.current = true;
      viaVoiceRef.current = true;
      if (wake.question) { void send(wake.question, true); return; }
      const reply = WAKE_REPLY[lang];
      const timer = setTimeout(() => announce(reply), 0);
      return () => { clearTimeout(timer); wakeSeenRef.current = 0; };
    }
    byWakeRef.current = false;
    if (greetedRef.current) return;
    greetedRef.current = true;
    viaVoiceRef.current = false;
    speak(greeting.es);
  }, [open, wake?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => { stopListening(); stopSpeaking(); setInterim(""); setState("idle"); byWakeRef.current = false; onClose(); };
  useEffect(() => { closeRef.current = close; });

  // Mientras está abierta usa el micrófono: «Hey Axira» se aparta y vuelve al cerrarla.
  useEffect(() => {
    if (!open) return;
    claimMic(true);
    return () => claimMic(false);
  }, [open]);

  // Abierta con la voz: si no le hablas en un rato, se cierra sola y vuelve a esperar «Hey Axira».
  useEffect(() => {
    if (!open || state === "thinking" || state === "speaking" || interim) return;
    const timer = setTimeout(() => { if (byWakeRef.current) closeRef.current(); }, WAKE_IDLE_CLOSE_MS);
    return () => clearTimeout(timer);
  }, [open, state, interim, turns]);

  useEffect(() => () => { stopListening(); stopSpeaking(); }, [stopListening, stopSpeaking]);

  if (!open) return null;

  const status = state === "listening" ? t.listening : state === "thinking" ? t.thinking : state === "speaking" ? t.speaking : t.idle;
  const micAction = () => {
    unlockSpeech();
    // Escuchando: envía ya lo que dijiste (sin esperar la pausa). Hablando: la calla y te escucha.
    if (state === "listening") {
      const said = [committedRef.current, userTranscript(segsRef.current)].filter(Boolean).join(" ").trim();
      if (said) void send(said, true); else { stopListening(); setInterim(""); setState("idle"); }
      return;
    }
    if (state === "speaking") { stopSpeaking(); if (recRef.current) setState("listening"); else listen(); return; }
    listen();
  };

  return (
    <div className="axl" role="dialog" aria-label="Axira en vivo" data-state={state}>
      <div className="axl-stage" ref={stageRef}>
        <AxiraFace ref={faceRef} face={face} className="axl-photo" alt="Axira, asistente virtual de AxiomAI" onLevel={v => { mouthRef.current = v; }} />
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
