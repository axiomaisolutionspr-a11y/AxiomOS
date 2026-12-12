"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { pickVoice, speakableText } from "../../lib/axira-voice.mjs";
import { matchRespuesta } from "../../lib/axira-respuestas.mjs";
import { brief, canHearWhileSpeaking, hushKind, isPause, shouldBargeIn, spokenLimit, userPart } from "../../lib/axira-bargein.mjs";
import AxiraFace, { type AxiraFaceHandle, type FaceSet } from "./AxiraFace";
import AxiraVideo7, { AXIRA_V7, type AxiraVideo7Handle } from "./AxiraVideo7";
import AxiraLiveFace, { type AxiraLiveFaceHandle } from "./AxiraLiveFace";
import { useFloat } from "./useFloat";
import "./axira-live.css";

/** true: cara EN VIVO (una boca real de v7 para cada sonido, labios que cierran en m/b/p, parpadeo y escucha).
 *  false: video v7 en bucle mientras habla. 9-dic-2026: el CEO NO aprobó la cara en vivo ("quedó como cuando
 *  empezamos de cero"); queda apagada en el panel y se mide en /qa/axira-cara. */
export const AXIRA_LIVE_FACE = false;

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
    hands: "Conversación continua", hush: "✋ Callar", float: "◉ Dejar a Axira flotando", expand: "Abrir completo", tapHush: "Toca para callarla", tapFace: "Hablando · toca a Axira para callarla", tapTalk: "Toca y habla", onScreen: "El resto está en pantalla.",
  },
  en: {
    live: "LIVE", listening: "Listening…", thinking: "Thinking…", speaking: "Speaking", idle: "Tap the mic and talk",
    placeholder: "Or type to Axira…", send: "Send", mic: "Talk to Axira", stop: "Stop", mute: "Mute voice", unmute: "Unmute voice",
    close: "Close", note: "Axira is a virtual assistant powered by artificial intelligence.", noMic: "Your browser can't listen; you can type instead.",
    micDenied: "Allow the microphone in your browser to talk to Axira.", heard: "I didn't catch that. Tap the mic and try again.",
    hands: "Continuous conversation", hush: "✋ Stop talking", float: "◉ Keep Axira floating", expand: "Open full", tapHush: "Tap to stop her", tapFace: "Speaking · tap Axira to stop her", tapTalk: "Tap and talk", onScreen: "The rest is on screen.",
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

/** Saludo grabado con la voz aprobada de Axira 2.0 (v7). Se empieza a reproducir en el mismo toque que abre el
 *  panel (los teléfonos solo dejan sonar audio que empieza con un toque). */
export const GREETING_V7 = { video: AXIRA_V7.greeting, text: AXIRA_V7.greetingText };
let primed: HTMLVideoElement | null = null;
export function primeGreeting() {
  try {
    const v = document.createElement("video");
    v.src = GREETING_V7.video;
    v.playsInline = true;
    v.preload = "auto";
    v.play().catch(() => { /* sin permiso: se saluda con la voz del navegador */ });
    primed = v;
  } catch { primed = null; }
}

/** Voz del servidor (la misma en todos los teléfonos y navegadores). Apagada mientras /api/axira/voz diga 404. */
let ttsOff = false;
async function serverVoice(text: string, lang: "es" | "en"): Promise<HTMLAudioElement | null> {
  if (ttsOff) return null;
  try {
    const r = await fetch("/api/axira/voz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, lang }) });
    if (r.status === 404 || r.status === 501) { ttsOff = true; return null; }
    if (!r.ok) return null;
    const url = URL.createObjectURL(await r.blob());
    const a = new Audio(url);
    a.addEventListener("ended", () => URL.revokeObjectURL(url), { once: true });
    return a;
  } catch { return null; }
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

export default function AxiraLive({ open, onClose, ask, greeting, subtitle, face = "v4", interruptible = false, startFloating = false, onFloating, respuestas = false, escucha = false }: {
  open: boolean; onClose: () => void; ask: AxiraAsk; greeting: { es: string; en: string }; subtitle?: string;
  /** "v4": Axira 2.0 (v7) con su video real y su voz real en el saludo. Un FaceSet usa la cara anterior. */
  face?: "v4" | FaceSet;
  /** CRM: se le puede interrumpir hablándole («cállate», «para»…), hay botón Callar y en voz contesta corto.
   *  En la web pública queda apagado para no abrir el micrófono del visitante mientras ella habla. */
  interruptible?: boolean;
  /** Aparece ya como círculo y en silencio (al volver a abrir el CRM). */
  startFloating?: boolean;
  onFloating?: (floating: boolean) => void;
  /** Web pública: las preguntas frecuentes se contestan con su video grabado (voz y boca reales, al instante)
   *  y mientras escucha se ve su video de escucha. En el CRM queda apagado. */
  respuestas?: boolean;
  /** Cara tranquila (video de escucha) en respuestas libres, sin respuestas grabadas. Para el CRM. */
  escucha?: boolean;
}) {
  const v4 = face === "v4";
  const [lang, setLang] = useState<"es" | "en">("es");
  const [state, setState] = useState<State>("idle");
  const [turns, setTurns] = useState<AxiraTurn[]>(() => [{ role: "assistant", text: face === "v4" ? GREETING_V7.text : greeting.es }]);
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
  const faceRef = useRef<(AxiraFaceHandle & Partial<AxiraVideo7Handle> & Partial<Pick<AxiraLiveFaceHandle, "listening">>) | null>(null);
  const audioRef = useRef<HTMLMediaElement | null>(null);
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

  // Micrófono abierto mientras ella habla, para poder interrumpirla.
  const monitorRef = useRef<Recognition | null>(null);
  const micUsedRef = useRef(false);
  const stopMonitor = useCallback(() => {
    const m = monitorRef.current;
    monitorRef.current = null;
    if (m) { m.onend = null; m.onresult = null; m.onerror = null; try { m.abort(); } catch { /* ignore */ } }
  }, []);

  // Cada vez que habla lleva su propia ficha: al callarla se anula, y nada que llegue tarde la vuelve a activar.
  const speakToken = useRef<object | null>(null);
  // Cronómetro de QA (?medir=1): de enviar la pregunta a que salga el texto y el primer sonido.
  const timing = useRef<{ t0: number; text?: number; kind: string } | null>(null);
  // Solo se muestra después de una pregunta, así que leer la URL aquí no cambia lo que pinta el servidor.
  const [medir] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("medir"));
  const [metric, setMetric] = useState("");
  const markSound = useCallback((via: string) => {
    const tm = timing.current;
    if (!tm) return;
    timing.current = null;
    const voz = (performance.now() - tm.t0) / 1000;
    const txt = tm.text !== undefined ? ` · texto ${tm.text.toFixed(2)} s` : "";
    const line = `⏱ ${tm.kind}${txt} · primer sonido ${voz.toFixed(2)} s (${via})`;
    setMetric(line);
    try { console.info("[axira-tiempo]", line); } catch { /* nada */ }
  }, []);
  const silence = useCallback(() => {
    speakToken.current = null;
    speakingRef.current = false;
    faceRef.current?.stop();
    const au = audioRef.current; audioRef.current = null;
    if (au) { try { au.pause(); } catch { /* ignore */ } }
    try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
  }, []);
  const stopSpeaking = useCallback(() => { stopMonitor(); silence(); }, [stopMonitor, silence]);

  const stopListening = useCallback(() => {
    const rec = recRef.current;
    recRef.current = null;
    faceRef.current?.listening?.(false);
    if (rec) { rec.onend = null; rec.onresult = null; rec.onerror = null; try { rec.abort(); } catch { /* ignore */ } }
  }, []);

  const listenRef = useRef<() => void>(() => {});

  const sendRef = useRef<(text: string, viaVoice: boolean) => void>(() => {});
  const monitorLoop = useRef<(saying: string, restarts?: number) => void>(() => {});
  const monitor = useCallback((saying: string, restarts = 0) => {
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor || !interruptible || !micUsedRef.current || !canHearWhileSpeaking()) return; // solo si ya usó el micrófono: nunca pide permiso por sorpresa
    stopMonitor();
    const token = speakToken.current;
    const rec = new Ctor();
    rec.lang = lang === "en" ? "en-US" : "es-US";
    rec.interimResults = true; rec.continuous = true; rec.maxAlternatives = 1;
    let barged = false, blocked = false, text = "", quiet: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      clearTimeout(quiet);
      if (monitorRef.current !== rec) return;
      stopMonitor(); setInterim("");
      const said = userPart(text, saying).trim();
      if (hushKind(said || text, saying) || isPause(said)) { setState("idle"); return; } // se calla y no contesta
      if (said) sendRef.current(said, true); else listenRef.current();
    };
    rec.onresult = (e) => {
      text = ""; for (let i = 0; i < e.results.length; i++) text += ` ${e.results[i][0].transcript}`;
      if (!barged && shouldBargeIn(text, saying)) { barged = true; silence(); setState("listening"); }
      if (barged) { setInterim(userPart(text, saying)); clearTimeout(quiet); quiet = setTimeout(settle, 1300); }
    };
    rec.onerror = (e) => { blocked = e.error !== "no-speech" && e.error !== "aborted"; };
    rec.onend = () => {
      if (barged) { settle(); return; }
      if (monitorRef.current === rec) monitorRef.current = null;
      // El teléfono cierra el micrófono a los pocos segundos: se reabre mientras ella siga hablando.
      if (!blocked && restarts < 20) setTimeout(() => { if (token && speakToken.current === token && !monitorRef.current) monitorLoop.current(saying, restarts + 1); }, 120);
    };
    monitorRef.current = rec;
    try { rec.start(); } catch { monitorRef.current = null; }
  }, [interruptible, lang, silence, stopMonitor]);
  useEffect(() => { monitorLoop.current = monitor; }, [monitor]);

  const browserSpeak = useCallback((clean: string, done: () => void) => {
    const token = speakToken.current;
    const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
    if (!synth) { done(); return; }
    const voice = pickVoice(synth.getVoices(), lang) as SpeechSynthesisVoice | null;
    const parts = chunks(clean);
    speakingRef.current = true;
    setState("speaking");
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part);
      u.lang = voice?.lang || (lang === "en" ? "en-US" : "es-US");
      if (voice) u.voice = voice;
      u.rate = 1.02; u.pitch = 1.05;
      // Lip sync: the mouth follows the text of this sentence and re-aligns on every word the voice reaches.
      u.onstart = () => { if (i === 0) markSound("voz del navegador"); faceRef.current?.start(part, lang, u.rate); };
      u.onboundary = (e) => { if (!e.name || e.name === "word") faceRef.current?.boundary(e.charIndex); };
      const finish = () => { if (speakToken.current !== token) return; faceRef.current?.end(); if (i === parts.length - 1) done(); };
      u.onend = finish; u.onerror = finish;
      try { synth.speak(u); } catch { finish(); }
    });
  }, [lang, setState, markSound]);

  const speak = useCallback((text: string) => {
    const full = speakableText(text);
    const clean = interruptible ? brief(full, spokenLimit(), t.onScreen) : full;
    const token = {};
    const done = () => {
      if (speakToken.current !== token) return;
      speakToken.current = null;
      stopMonitor();
      speakingRef.current = false;
      if (!openRef.current) return;
      setState("idle");
      if (handsFree && viaVoiceRef.current && canListen) setTimeout(() => { if (openRef.current && stateRef.current === "idle") listenRef.current(); }, 350);
    };
    stopSpeaking();
    speakToken.current = token;
    if (muted || !clean) { done(); return; }
    monitor(clean);
    if (v4) {
      // Voz del servidor si está activada; si no, la del navegador.
      speakingRef.current = true;
      setState("speaking");
      // Frase por frase: pide la primera, la dice mientras se genera la siguiente (empieza a hablar antes).
      const parts = chunks(clean);
      let i = 0;
      let next = serverVoice(parts[0], lang);
      const playNext = () => {
        void next.then(au => {
          if (speakToken.current !== token || !speakingRef.current) return;
          if (!au) { browserSpeak(parts.slice(i).join(" "), done); return; }
          if (i + 1 < parts.length) next = serverVoice(parts[i + 1], lang);
          audioRef.current = au;
          faceRef.current?.follow?.(au, parts[i]);
          if (i === 0) au.addEventListener("playing", () => markSound("voz del servidor"), { once: true });
          const fin = () => {
            if (audioRef.current !== au) return;
            audioRef.current = null;
            i += 1;
            if (i < parts.length && speakToken.current === token) { playNext(); return; }
            faceRef.current?.stop(); done();
          };
          au.onended = fin; au.onerror = fin;
          au.play().catch(() => { if (speakToken.current !== token) return; audioRef.current = null; browserSpeak(parts.slice(i).join(" "), done); });
        });
      };
      playNext();
      return;
    }
    browserSpeak(clean, done);
  }, [lang, muted, handsFree, canListen, stopSpeaking, stopMonitor, monitor, interruptible, t, v4, browserSpeak, markSound]);


  // Respuesta frecuente grabada: su video con su voz. Si el navegador no lo deja sonar, la dice la voz normal.
  const playRecorded = useCallback((text: string, video: string) => {
    stopSpeaking();
    if (muted) { setState("idle"); return; }
    const token = {};
    speakToken.current = token;
    const v = faceRef.current?.playClip?.(video, () => { if (speakToken.current === token) speak(text); });
    if (!v) { speak(text); return; }
    audioRef.current = v;
    if (!v.paused) markSound("video grabado"); else v.addEventListener("playing", () => markSound("video grabado"), { once: true });
    speakingRef.current = true;
    setState("speaking");
    monitor(text);
    v.addEventListener("ended", () => {
      if (audioRef.current !== v || speakToken.current !== token) return;
      audioRef.current = null;
      speakToken.current = null;
      stopMonitor();
      speakingRef.current = false;
      if (!openRef.current) return;
      setState("idle");
      if (handsFree && viaVoiceRef.current && canListen) setTimeout(() => { if (openRef.current && stateRef.current === "idle") listenRef.current(); }, 350);
    }, { once: true });
  }, [muted, handsFree, canListen, speak, stopSpeaking, stopMonitor, monitor, markSound]);

  const send = useCallback(async (text: string, viaVoice: boolean) => {
    const clean = text.trim().slice(0, 900);
    if (!clean || stateRef.current === "thinking") return;
    viaVoiceRef.current = viaVoice;
    stopListening(); stopSpeaking();
    setInterim(""); setNotice("");
    const history = turnsRef.current.slice(-10);
    const recorded = respuestas && v4 ? matchRespuesta(clean, lang) : null;
    timing.current = { t0: performance.now(), kind: recorded ? "grabada" : "libre" };
    setMetric("");
    if (recorded) {
      setTurns(prev => [...prev, { role: "user", text: clean }, { role: "assistant", text: recorded.text }]);
      playRecorded(recorded.text, recorded.video);
      return;
    }
    setTurns(prev => [...prev, { role: "user", text: clean }]);
    setState("thinking");
    let result: Awaited<ReturnType<AxiraAsk>>;
    try { result = await ask(clean, history, lang); } catch { result = { ok: false, error: lang === "en" ? "I couldn't connect. Try again." : "No me pude conectar. Intenta otra vez." }; }
    if (!openRef.current) return;
    if (!result.ok) { timing.current = null; setState("idle"); setNotice(result.error); return; }
    if (timing.current) timing.current.text = (performance.now() - timing.current.t0) / 1000;
    setTurns(prev => [...prev, { role: "assistant", text: result.text }]);
    speak(result.speech || result.text);
  }, [ask, lang, speak, stopListening, stopSpeaking, respuestas, v4, playRecorded]);

  useEffect(() => { sendRef.current = send; }, [send]);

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
      faceRef.current?.listening?.(false);
      recRef.current = null;
      const said = finalText.trim();
      if (said && interruptible && hushKind(said)) { setInterim(""); setState("idle"); }
      else if (said) void send(said, true);
      else { setInterim(""); if (stateRef.current === "listening") setState("idle"); }
    };
    recRef.current = rec;
    micUsedRef.current = true;
    setNotice(""); setInterim("");
    setState("listening");
    faceRef.current?.listening?.(true);
    try { rec.start(); } catch { setState("idle"); }
  }, [lang, send, stopListening, stopSpeaking, interruptible, t]);
  useEffect(() => { listenRef.current = listen; }, [listen]);

  const greet = useCallback(() => {
    const au = primed; primed = null;
    if (v4 && au && !muted) {
      // Saludo real de Axira 2.0: su voz aprobada y su boca cuadro por cuadro del mismo video.
      audioRef.current = au;
      speakingRef.current = true;
      setState("speaking");
      // El mismo video se reusa después para las respuestas grabadas: estos avisos solo cuentan para el saludo.
      const isGreeting = () => au.src.includes(GREETING_V7.video);
      const fin = () => { if (audioRef.current !== au || !isGreeting()) return; audioRef.current = null; speakingRef.current = false; faceRef.current?.stop(); if (openRef.current) setState("idle"); };
      au.addEventListener("ended", fin, { once: true });
      au.addEventListener("error", () => { if (audioRef.current === au && isGreeting()) { audioRef.current = null; speak(GREETING_V7.text); } }, { once: true });
      faceRef.current?.playGreeting?.(au);
      if (au.paused && !au.ended) au.play().catch(() => { if (audioRef.current !== au) return; audioRef.current = null; speakingRef.current = false; speak(GREETING_V7.text); });
      return;
    }
    speak(v4 ? GREETING_V7.text : greeting.es);
  }, [v4, muted, speak, greeting.es]);

  // Greet once when opened; the click that opened the panel unlocks audio on phones.
  useEffect(() => {
    openRef.current = open;
    if (!open) { stopListening(); stopSpeaking(); return; }
    if (greetedRef.current) return;
    greetedRef.current = true;
    viaVoiceRef.current = false;
    if (!startFloating) greet(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const [mini, setMiniState] = useState(startFloating);
  const setMini = (v: boolean) => { setMiniState(v); onFloating?.(v); };
  const close = () => { setMini(false); stopListening(); stopSpeaking(); setInterim(""); setState("idle"); onClose(); };

  // Al desmontar se calla. Se espera un instante: en modo desarrollo React desmonta y vuelve a montar
  // enseguida, y eso cortaba el saludo.
  const aliveRef = useRef(false);
  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; setTimeout(() => { if (!aliveRef.current) { stopListening(); stopSpeaking(); } }, 0); };
  }, [stopListening, stopSpeaking]);

  const micAction = () => {
    unlockSpeech();
    if (state === "thinking") return;
    if (state === "listening") { const r = recRef.current ?? monitorRef.current; if (r) { try { r.stop(); } catch { /* ignore */ } } return; }
    if (state === "speaking") { stopSpeaking(); setState("idle"); return; }
    listen();
  };
  const { pos, place, handlers } = useFloat(open && mini, micAction);
  useEffect(() => { if (startFloating) place(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const float = () => { place(); setMini(true); };

  if (!open) return null;

  const status = state === "listening" ? t.listening : state === "thinking" ? t.thinking : state === "speaking" ? (interruptible ? t.tapFace : t.speaking) : t.idle;
  const tag = notice || (state === "speaking" ? t.tapHush : state === "idle" ? t.tapTalk : status);

  return (
    <div className="axl" role="dialog" aria-label="Axira en vivo" data-state={state} data-mini={mini ? "1" : undefined} style={mini && pos ? { left: pos.x, top: pos.y } : undefined}>
      <div className="axl-stage" ref={stageRef}>
        {v4
          ? AXIRA_LIVE_FACE
            ? <AxiraLiveFace ref={faceRef as React.Ref<AxiraLiveFaceHandle>} className="axl-photo axl-v4" alt="Axira, asistente virtual de AxiomAI" onLevel={v => { mouthRef.current = v; }} />
            : <AxiraVideo7 ref={faceRef as React.Ref<AxiraVideo7Handle>} escucha={respuestas || escucha} className="axl-photo axl-v4" alt="Axira, asistente virtual de AxiomAI" onLevel={v => { mouthRef.current = v; }} />
          : <AxiraFace ref={faceRef} face={face as FaceSet} className="axl-photo" alt="Axira, asistente virtual de AxiomAI" onLevel={v => { mouthRef.current = v; }} />}
        <span className="axl-holo" aria-hidden="true" />
        <span className="axl-ring" aria-hidden="true" />
        <span className="axl-scan" aria-hidden="true" />
        {interruptible && !mini && state === "speaking" && <button type="button" className="axl-face" onClick={() => { stopSpeaking(); setState("idle"); }} aria-label={t.hush} />}
        <div className="axl-top">
          <span className="axl-live"><i />{t.live}</span>
          <div className="axl-tools">
            {interruptible && state === "speaking" && <button type="button" style={{ width: "auto", padding: "0 14px", borderRadius: 999, fontWeight: 700 }} onClick={() => { stopSpeaking(); setState("idle"); }}>{t.hush}</button>}
            <button type="button" onClick={() => setLang(lang === "es" ? "en" : "es")} aria-label={lang === "es" ? "Switch to English" : "Cambiar a español"}>{lang === "es" ? "EN" : "ES"}</button>
            <button type="button" onClick={() => { if (!muted) stopSpeaking(); setMuted(!muted); }} aria-pressed={muted} aria-label={muted ? t.unmute : t.mute}>{muted ? "🔇" : "🔊"}</button>
            <button type="button" onClick={interruptible ? float : close} aria-label={interruptible ? t.float : t.close}>✕</button>
          </div>
        </div>
        <div className="axl-name"><strong>Axira</strong><span>{subtitle || "AxiomAI Solutions"}</span></div>
        <div className="axl-bars" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></div>
      </div>
      {mini && <>
        <button type="button" className="axl-hit" aria-label={`Axira: ${tag}`} {...handlers} />
        <button type="button" className="axl-corner expand" onClick={() => setMini(false)} aria-label={t.expand} title={t.expand}>⤢</button>
        <button type="button" className="axl-corner close" onClick={close} aria-label={t.close} title={t.close}>✕</button>
        <span className="axl-tag" aria-live="polite">{tag}</span>
      </>}

      {!mini && <div className="axl-body">
        <p className="axl-status" aria-live="polite">{status}</p>
        {medir && metric && <p className="axl-status" data-medir style={{ opacity: 0.8, fontSize: 12 }}>{metric}</p>}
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
        {interruptible && <button type="button" className="axl-float" onClick={float}>{t.float}</button>}
        <label className="axl-hands"><input type="checkbox" checked={handsFree} onChange={e => setHandsFree(e.target.checked)} />{t.hands}</label>
        <p className="axl-note">{canListen ? t.note : t.noMic}</p>
      </div>}
    </div>
  );
}
