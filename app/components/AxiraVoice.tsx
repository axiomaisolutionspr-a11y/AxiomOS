"use client";
// "Hablar con Axira": conversación por voz con el CRM.
// Axira escucha, contesta en voz alta y, si lo que pides cambia algo o le escribe a un cliente,
// te lee el plan y espera tu "sí" (o el botón Aprobar). Nada se hace sin esa confirmación.
// Usa la voz y el dictado del navegador: no tiene costo por uso.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { interpretCommand, parseReply, speakable } from "../lib/crm-commands.js";
import { VOICE_PRICE_CENTS, accessLabel, type AccessState } from "../lib/feature-access.mjs";
import { pickVoice as pickSharedVoice } from "../lib/axira-voice.mjs";
import { brief, canHearWhileSpeaking, hushKind, shouldBargeIn, spokenLimit, spokenSteps, userPart } from "../lib/axira-bargein.mjs";
import "./axira-voice.css";
import AxiraContactList from "./AxiraContactList";

export type VoiceResult = ReturnType<typeof interpretCommand>[number];
export type VoiceReview = { results: VoiceResult[]; picked: boolean[][]; extra: string[][] };
export type VoiceOutcome = { ok: boolean; message: string }[];
export type VoiceAccess = AccessState;
type Phase = "idle" | "listening" | "thinking" | "speaking" | "confirming" | "working";
type Entry = { id: number; who: "you" | "axira"; text: string; review?: VoiceReview; status?: "open" | "working" | "done" | "cancelled"; outcome?: VoiceOutcome };

const T = {
  es: {
    open: "Hablar con Axira", title: "Axira", close: "Cerrar", hush: "Callar", type: "O escríbelo aquí…", send: "Enviar",
    hello: "Hola, soy Axira. ¿En qué te puedo ayudar?", bye: "Aquí estoy cuando me necesites.", plan: "Esto es lo que voy a hacer:", ask: "¿Lo hago?",
    client: "Ojo: esto le llega al cliente.", done: "Listo, ya está hecho.", partial: "Hice una parte. Esto no se pudo:", none: "No se pudo:",
    onScreen: "El resto está en pantalla.", manySteps: (n: number) => `Son ${n} pasos; los tienes en pantalla.`,
    cancelled: "Está bien, no hice nada.", dropped: "Dejé lo anterior sin hacer.", nothing: "Eso no lo puedo hacer desde aquí.",
    unknownTail: (a: string, b: string) => `Puedes decirme, por ejemplo: ${a}. O: ${b}.`, more: (n: number) => `y ${n} más; los tienes en pantalla.`,
    noMic: "Este navegador no deja dictar. Puedes escribirme abajo.", miss: "No te oí. Toca el micrófono cuando quieras hablar.",
    phase: { idle: "Toca el micrófono para hablar", listening: "Te escucho…", thinking: "Pensando…", speaking: "Axira está hablando · toca para interrumpir", confirming: "¿Lo hago? Di «sí» o «no»", working: "Haciéndolo…" },
    idleAsk: "No tengo nada pendiente. ¿Qué necesitas?", stillPending: "Lo de antes sigue esperando: ¿lo hago? Di «sí» o «no».",
    approve: "Aprobar", cancel: "Cancelar", you: "Tú", sayYes: "Di «sí» para hacerlo o «no» para dejarlo.",
    renewTitle: "Terminó tu prueba gratis", renewText: (p: string) => `Para seguir hablándole al CRM, renueva «Hablar con Axira» por ${p} al mes (más IVU). Pagas en la página segura de Stripe y puedes cancelar cuando quieras.`,
    renewBtn: (p: string) => `Renovar ahora · ${p}/mes`, renewing: "Abriendo el pago seguro…", simEnd: "Ver cómo se ve cuando termina la prueba", simBack: "Volver a la prueba",
    renewSay: "Tu prueba gratis terminó. Toca Renovar para seguir usándome.",
    mini: "Minimizar", expand: "Abrir completo", pip: "Ventana aparte", pipOn: "Axira está en una ventana aparte", pipBack: "Traerla aquí",
    tapTalk: "Toca para hablar", yes: "Sí", no: "No",
    soloTitle: "¿En qué te ayudo?", soloSub: "Toca y háblame. Puedes interrumpirme cuando quieras.", openCrm: "Abrir el CRM", barge: "Escucharte mientras hablo",
  },
  en: {
    open: "Talk to Axira", title: "Axira", close: "Close", hush: "Stop", type: "Or type it here…", send: "Send",
    hello: "Hi, I'm Axira. What do you need?", bye: "I'm here whenever you need me.", plan: "Here's what I'll do:", ask: "Should I do it?",
    client: "Heads up: this reaches the client.", done: "Done.", partial: "I did part of it. This failed:", none: "This failed:",
    onScreen: "The rest is on screen.", manySteps: (n: number) => `It's ${n} steps; they're on screen.`,
    cancelled: "Okay, I didn't do anything.", dropped: "I left the previous request undone.", nothing: "I can't do that from here.",
    unknownTail: (a: string, b: string) => `You can say, for example: ${a}. Or: ${b}.`, more: (n: number) => `and ${n} more on screen.`,
    noMic: "This browser can't take dictation. You can type below.", miss: "I didn't hear you. Tap the mic when you want to talk.",
    phase: { idle: "Tap the mic to talk", listening: "Listening…", thinking: "Thinking…", speaking: "Axira is speaking · tap to interrupt", confirming: "Should I do it? Say “yes” or “no”", working: "Working on it…" },
    idleAsk: "Nothing is pending. What do you need?", stillPending: "The earlier plan is still waiting: should I do it? Say yes or no.",
    approve: "Approve", cancel: "Cancel", you: "You", sayYes: "Say “yes” to do it or “no” to skip it.",
    renewTitle: "Your free trial ended", renewText: (p: string) => `To keep talking to your CRM, renew “Talk to Axira” for ${p} a month (plus tax). You pay on Stripe's secure page and can cancel anytime.`,
    renewBtn: (p: string) => `Renew now · ${p}/mo`, renewing: "Opening secure checkout…", simEnd: "See what happens when the trial ends", simBack: "Back to the trial",
    renewSay: "Your free trial ended. Tap Renew to keep using me.",
    mini: "Minimize", expand: "Open full", pip: "Pop out", pipOn: "Axira is in a separate window", pipBack: "Bring it back",
    tapTalk: "Tap to talk", yes: "Yes", no: "No",
    soloTitle: "How can I help?", soloSub: "Tap and talk. You can interrupt me anytime.", openCrm: "Open the CRM", barge: "Listen while I talk",
  },
};

type Rec = { lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean; start: () => void; stop: () => void; abort: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error?: string }) => void) | null };

export default function AxiraVoice({ lang = "es", interpret, execute, examples, note, floating = true, access, onFirstUse, onRenew, demoAccess = false, solo = false, onOpenContact, onViewList, storeKey }: {
  lang?: "es" | "en"; interpret: (text: string) => VoiceReview | Promise<VoiceReview>; execute: (review: VoiceReview) => Promise<VoiceOutcome>;
  onOpenContact?: (prospectId: string, call?: { mode: "axira" | "empresa"; goal: string }) => void;
  /** Si la página enseña la lista de contactos, aquí solo va un botón que lleva a ella (no se tapa el CRM). */
  onViewList?: () => void;
  /** Guarda la conversación de la ventana en este equipo (12 h) para retomarla. */
  storeKey?: string;
  examples: string[]; note?: string; floating?: boolean; solo?: boolean;
  access?: VoiceAccess; onFirstUse?: () => Promise<VoiceAccess | null>; onRenew?: () => Promise<{ url?: string; error?: string }>; demoAccess?: boolean;
}) {
  const c = T[lang];
  const [acc, setAcc] = useState<VoiceAccess | undefined>(access);
  const [renewMsg, setRenewMsg] = useState("");
  const [renewing, setRenewing] = useState(false);
  const price = `$${(VOICE_PRICE_CENTS / 100).toFixed(2)}`;
  const locked = Boolean(acc && !acc.usable);
  const chip = acc ? accessLabel(acc, lang) : "";
  const [open, setOpen] = useState(false);              // hay una conversación en curso
  const [view, setView] = useState<"button" | "mini" | "panel">("button");
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [pipWin, setPipWin] = useState<Window | null>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => { setHost(document.body); }, []);
  const [pipOk, setPipOk] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [log, setLog] = useState<Entry[]>([]);
  const [typed, setTyped] = useState("");
  const [hint, setHint] = useState("");
  const recRef = useRef<Rec | null>(null);
  const openRef = useRef(false);
  const pendingRef = useRef<number | null>(null);     // id de la entrada con un plan esperando "sí"
  const logRef = useRef<Entry[]>([]);
  const missesRef = useRef(0);
  const heardRef = useRef(false);
  const fnRef = useRef({ interpret, execute });
  const listEnd = useRef<HTMLDivElement | null>(null);
  useEffect(() => { fnRef.current = { interpret, execute }; }, [interpret, execute]);
  useEffect(() => { logRef.current = log; listEnd.current?.scrollIntoView({ block: "end" }); }, [log]);
  // Retomar la conversación: se recupera lo que había en la ventana (planes sin aprobar incluidos: se aprueban tocando «Aprobar»).
  const restored = useRef(false);
  useEffect(() => {
    if (!storeKey) return;
    try {
      const d = JSON.parse(localStorage.getItem(storeKey) ?? "null");
      if (d && Date.now() - Number(d.at) <= 12 * 3600_000 && Array.isArray(d.log) && d.log.length) {
        const back = (d.log as Entry[]).slice(-30).map((e) => e.status === "working" ? { ...e, status: "done" as const } : e);
        seq.current = Math.max(0, ...back.map((e) => Number(e.id) || 0));
        setLog(back);
      } else if (d) localStorage.removeItem(storeKey);
    } catch { /* sin almacenamiento */ }
    restored.current = true;
  }, [storeKey]);
  useEffect(() => {
    if (!storeKey || !restored.current) return;
    try { if (log.length) localStorage.setItem(storeKey, JSON.stringify({ at: Date.now(), log })); } catch { /* lleno o bloqueado */ }
  }, [log, storeKey]);
  useEffect(() => () => { openRef.current = false; recRef.current?.abort(); if (typeof window !== "undefined") window.speechSynthesis?.cancel(); }, []);

  const seq = useRef(0);
  const push = (e: Omit<Entry, "id">) => { seq.current += 1; const id = seq.current; setLog((l) => [...l, { ...e, id }].slice(-30)); return id; };
  const patch = (id: number, p: Partial<Entry>) => setLog((l) => l.map((e) => e.id === id ? { ...e, ...p } : e));

  // ---------- Hablar ----------
  const pickVoice = () => pickSharedVoice(window.speechSynthesis?.getVoices() ?? [], lang) as SpeechSynthesisVoice | null;
  // En teléfonos el navegador a veces no avisa que terminó de hablar (iOS) o corta frases largas (Chrome):
  // se habla por oraciones y un reloj de respaldo da por terminado el turno para no quedar «sorda».
  const lastSaid = useRef("");
  // Turno de voz actual y si lo cortamos a propósito («Callar», micrófono, botones, barge-in).
  // En Android, abrir el micrófono mientras Axira habla a veces CORTA la voz con «interrupted»:
  // antes eso dejaba a Axira muda y sin escuchar (no hacía nada con la siguiente orden). Ahora ese
  // corte inesperado termina el turno normal y vuelve a escuchar.
  const speakSeq = useRef(0);
  const cutRef = useRef(false);
  const shush = () => { cutRef.current = true; if (typeof window !== "undefined") window.speechSynthesis?.cancel(); };
  const speak = (text: string, after?: () => void) => {
    const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
    const say = speakable(text, lang);
    if (!synth || !say) { after?.(); return; }
    synth.cancel();
    const my = ++speakSeq.current; cutRef.current = false;
    lastSaid.current = say;
    const parts = say.match(/[^.!?¿¡]+[.!?]*|[¿¡][^?!]+[?!]/g)?.map((x) => x.trim()).filter(Boolean) ?? [say];
    const v = pickVoice();
    let doneOnce = false, idx = 0;
    const finish = () => { if (doneOnce) return; doneOnce = true; clearTimeout(guard); stopDuplex(); if (openRef.current) setTimeout(() => { if (openRef.current) after?.(); }, 350); };
    let guard = setTimeout(finish, 4000 + say.length * 90);
    const next = () => {
      if (doneOnce) return;
      if (idx >= parts.length) { finish(); return; }
      const u = new SpeechSynthesisUtterance(parts[idx++]);
      if (v) u.voice = v;
      u.lang = v?.lang ?? (lang === "en" ? "en-US" : "es-US"); u.rate = 1.04; u.pitch = 1.05;
      u.onend = next; u.onerror = (e) => { if ((e as SpeechSynthesisErrorEvent).error === "interrupted" || (e as SpeechSynthesisErrorEvent).error === "canceled") {
        if (doneOnce) return;
        doneOnce = true; clearTimeout(guard);
        // Corte que no pedimos (el teléfono): se termina el turno como si hubiera acabado de hablar.
        setTimeout(() => { if (speakSeq.current === my && !cutRef.current && openRef.current) { stopDuplex(); after?.(); } }, 400);
        return; } next(); };
      clearTimeout(guard); guard = setTimeout(finish, 4000 + (parts.slice(idx - 1).join(" ").length) * 90);
      synth.speak(u);
    };
    setPhase("speaking");
    next();
    // Escucha mientras habla: si la persona habla encima, Axira se calla y la atiende (como la recepcionista).
    if (bargeOn) startDuplex(say, () => { doneOnce = true; clearTimeout(guard); cutRef.current = true; synth.cancel(); });
  };
  const hush = () => { stopDuplex(); shush(); setPhase(pendingRef.current ? "confirming" : "idle"); };
  // Le dijeron «cállate» o «detente»: se calla sin contestar. Con «detente» lo pendiente queda cancelado;
  // con «cállate» sigue esperando el sí o el no.
  const quietDown = (kind: "quiet" | "halt") => {
    heardRef.current = true; stopDuplex(); recRef.current?.abort(); shush(); missesRef.current = 0; setHint("");
    if (kind === "halt" && pendingRef.current) { cancelPlan(pendingRef.current, false); push({ who: "axira", text: c.cancelled }); }
    if (pendingRef.current) { setPhase("confirming"); setTimeout(listen, 300); } else setPhase("idle");
  };

  // ---------- Escuchar mientras habla ----------
  const [bargeOn, setBargeOn] = useState(true);
  useEffect(() => { try { if (localStorage.getItem("axira-interrumpir") === "0") setBargeOn(false); } catch { /* */ } }, []);
  const toggleBarge = () => setBargeOn((v) => { try { localStorage.setItem("axira-interrumpir", v ? "0" : "1"); } catch { /* */ } return !v; });
  const duplexRef = useRef<Rec | null>(null);
  const stopDuplex = () => { const d = duplexRef.current; duplexRef.current = null; try { d?.abort(); } catch { /* */ } };
  const startDuplex = (saying: string, silence: () => void, restarts = 0) => {
    const W = window as unknown as Record<string, unknown>;
    const Ctor = (W.SpeechRecognition ?? W.webkitSpeechRecognition) as (new () => Rec) | undefined;
    if (!Ctor || !canHearWhileSpeaking()) return; // iPhone: por turnos
    stopDuplex();
    const rec = new Ctor();
    rec.lang = langs[Math.min(langIdx.current, langs.length - 1)]; rec.interimResults = true; rec.maxAlternatives = 1;
    (rec as unknown as { continuous: boolean }).continuous = true;
    let barged = false, blocked = false, text = "", quiet: ReturnType<typeof setTimeout> | undefined;
    const done = () => { if (duplexRef.current !== rec) return; stopDuplex(); const said = userPart(text, saying).trim(); const h = hushKind(said || text, saying); if (h) { quietDown(h); return; } if (said) { missesRef.current = 0; setHint(""); handle(said); } else listen(); };
    rec.onresult = (e) => {
      const list = e.results as unknown as ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
      text = ""; for (let i = 0; i < list.length; i++) text += ` ${list[i]?.[0]?.transcript ?? ""}`;
      if (!barged && shouldBargeIn(text, saying)) { barged = true; silence(); setPhase("listening"); }
      if (barged) { setHint(`«${userPart(text, saying).slice(-80)}»`); clearTimeout(quiet); quiet = setTimeout(done, 1300); } // al callarse la persona, contesta
    };
    rec.onerror = (e) => { blocked = ["not-allowed", "service-not-allowed", "audio-capture", "network", "language-not-supported"].includes(e.error ?? ""); /* si el teléfono no deja escuchar y hablar a la vez, queda el toque para interrumpir */ };
    rec.onend = () => {
      if (duplexRef.current !== rec) return;
      if (barged) { clearTimeout(quiet); done(); return; }
      // Chrome/Android cierran el micrófono tras unos segundos aunque Axira siga hablando: se vuelve a abrir.
      duplexRef.current = null;
      if (!blocked && restarts < 20) setTimeout(() => { if (openRef.current && window.speechSynthesis?.speaking && !duplexRef.current && lastSaid.current === saying) startDuplex(saying, silence, restarts + 1); }, 120);
    };
    duplexRef.current = rec;
    try { rec.start(); } catch { duplexRef.current = null; }
  };

  // ---------- Escuchar ----------
  // Idiomas de dictado: si el teléfono no tiene es-PR, prueba es-US y luego es-ES.
  const langs = lang === "en" ? ["en-US"] : ["es-PR", "es-US", "es-ES", "es-MX"];
  const langIdx = useRef(0);
  const norm = (x: string) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9ñ ]/g, "").trim();
  // ¿Lo que «oyó» es su propia voz saliendo por la bocina? (el teléfono a veces la capta)
  const isEcho = (heard: string) => { const h = norm(heard), last = norm(lastSaid.current); return h.length > 6 && last.includes(h); };
  const hearingRef = useRef(false); // hay un micrófono abierto ahora mismo
  const listen = () => {
    if (!openRef.current) return;
    if (window.speechSynthesis?.speaking) { setTimeout(listen, 250); return; } // nunca escucha mientras habla: así no se oye a sí misma
    const W = window as unknown as Record<string, unknown>;
    const Ctor = (W.SpeechRecognition ?? W.webkitSpeechRecognition) as (new () => Rec) | undefined;
    if (!Ctor) { setHint(c.noMic); setPhase(pendingRef.current ? "confirming" : "idle"); return; }
    recRef.current?.abort();
    const rec = new Ctor();
    rec.lang = langs[Math.min(langIdx.current, langs.length - 1)]; rec.interimResults = true; rec.maxAlternatives = 1; rec.continuous = false;
    heardRef.current = false;
    let finalText = "", interim = "";
    rec.onresult = (e) => {
      const list = e.results as unknown as ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
      finalText = ""; interim = "";
      for (let i = 0; i < list.length; i++) { const t = list[i]?.[0]?.transcript ?? ""; if (list[i].isFinal) finalText += t; else interim += t; }
      if (finalText.trim() || interim.trim()) setHint(`«${(finalText + interim).trim().slice(-80)}»`);
    };
    rec.onerror = (e) => {
      const err = e.error ?? "";
      if (err === "not-allowed" || err === "service-not-allowed") { setHint(c.noMic); heardRef.current = true; setPhase("idle"); }
      else if (err === "language-not-supported" && langIdx.current < langs.length - 1) { langIdx.current += 1; heardRef.current = true; setTimeout(listen, 50); }
      else if (err === "audio-capture") { setHint(lang === "en" ? "Another app is using the microphone." : "Otra aplicación está usando el micrófono. Ciérrala y toca el micrófono."); heardRef.current = true; setPhase("idle"); }
      else if (err === "network") { setHint(lang === "en" ? "Dictation needs internet. Try again or type." : "El dictado necesita internet. Intenta otra vez o escríbelo."); heardRef.current = true; setPhase("idle"); }
    };
    rec.onend = () => {
      if (recRef.current === rec) hearingRef.current = false;
      if (!openRef.current || heardRef.current) return;
      // En Android el dictado a veces termina sin marcar el resultado como final: se usa lo último que oyó.
      const said = (finalText || interim).trim();
      const h = hushKind(said);
      if (h) { quietDown(h); return; }
      if (said && !isEcho(said)) { heardRef.current = true; missesRef.current = 0; setHint(""); handle(said); return; }
      missesRef.current += 1;
      if (missesRef.current < 3) listen(); else { setHint(c.miss); setPhase(pendingRef.current ? "confirming" : "idle"); }
    };
    recRef.current = rec; hearingRef.current = true; setHint(""); setPhase(pendingRef.current ? "confirming" : "listening");
    try { rec.start(); } catch { setTimeout(() => { try { rec.start(); } catch { setPhase("idle"); } }, 300); }
  };
  const talkThenListen = (text: string) => speak(text, listen);

  // ---------- Entender y responder ----------
  const describe = (r: VoiceResult) => {
    if (r.kind === "unknown") return `${r.title}. ${r.lines.length ? c.unknownTail(examples[0] ?? "", examples[1] ?? "") : ""}`;
    if (r.kind === "answer" && /[.?!]$/.test(r.title.trim())) return brief(r.title, spokenLimit(), c.onScreen); // respuesta de la IA: en voz, solo lo principal
    if (r.kind === "answer") return brief(`${r.title}. ${r.lines.slice(0, 3).join(". ")}${r.lines.length > 3 ? `, ${c.more(r.lines.length - 3)}` : ""}`, spokenLimit(), c.onScreen);
    return "";
  };
  // keep: plan que seguía esperando un «sí»; si la nueva respuesta no trae otro plan, sigue esperando (no se cancela solo porque la persona preguntó algo).
  const respond = async (text: string, keep: number | null = null) => {
    setPhase("thinking");
    let review: VoiceReview;
    try { review = await fnRef.current.interpret(text); }
    catch { review = { results: [{ kind: "unknown", title: lang === "en" ? "I couldn't think that through right now." : "No pude pensarlo ahora. Intenta otra vez.", lines: [] }], picked: [[]], extra: [[]] }; }
    if (!openRef.current) return;
    const spoken: string[] = [];
    let planEntry: number | null = null;
    review.results.forEach((r, i) => {
      if (r.kind !== "plan") { push({ who: "axira", text: r.kind === "answer" ? r.title : describe(r), review: { results: [r], picked: [[]], extra: [[]] } }); spoken.push(describe(r)); return; }
      const chosen = r.steps.filter((_, j) => review.picked[i][j]);
      if (!r.steps.length) { const why = review.extra[i].join(" ") || c.nothing; push({ who: "axira", text: why }); spoken.push(why); return; }
      planEntry = push({ who: "axira", text: c.plan, review, status: "open" });
      const warn = [...r.warnings, ...review.extra[i]];
      spoken.push(`${c.plan} ${spokenSteps(chosen.length ? chosen : r.steps, c.manySteps)} ${brief(warn.join(" "), 260, c.onScreen)} ${r.steps.some((s) => s.contactsClient) ? c.client : ""} ${chosen.length ? c.ask : c.sayYes}`);
    });
    // «Ábreme la conversación de…»: se abre la ficha en el CRM y la ventana de Axira se hace pequeña para que se vea.
    const opening = review.results.find((r) => r.kind === "answer" && r.open);
    if (opening && opening.kind === "answer" && opening.open && onOpenContact) { if (pipWin) window.focus(); else minimize(); onOpenContact(opening.open, opening.call); }
    if (planEntry && keep) cancelPlan(keep, false);
    if (!planEntry && keep && logRef.current.find((e) => e.id === keep)?.status === "open") {
      pendingRef.current = keep; setPendingId(keep);
      push({ who: "axira", text: c.stillPending });
      speak(`${spoken.join(" ")} ${c.stillPending}`, () => { setPhase("confirming"); listen(); });
      return;
    }
    pendingRef.current = planEntry; setPendingId(planEntry);
    if (planEntry) { speak(spoken.join(" "), () => { setPhase("confirming"); listen(); }); }
    else talkThenListen(spoken.join(" "));
  };

  const run = async (entryId: number) => {
    const entry = logRef.current.find((e) => e.id === entryId);
    if (!entry?.review || entry.status !== "open") return;
    pendingRef.current = null; setPendingId(null);
    patch(entryId, { status: "working" }); setPhase("working");
    let outcome: VoiceOutcome;
    try { outcome = await fnRef.current.execute(entry.review); }
    catch { outcome = [{ ok: false, message: lang === "en" ? "I couldn't confirm it was saved." : "No pude confirmar si se guardó. Revisa antes de repetirlo." }]; }
    patch(entryId, { status: "done", outcome });
    const bad = outcome.filter((o) => !o.ok);
    const msg = !bad.length ? c.done : bad.length === outcome.length ? `${c.none} ${bad.map((b) => b.message).join(". ")}` : `${c.partial} ${bad.map((b) => b.message).join(". ")}`;
    push({ who: "axira", text: msg });
    talkThenListen(msg);
  };
  const cancelPlan = (entryId: number, say = true) => {
    pendingRef.current = null; setPendingId(null); patch(entryId, { status: "cancelled" });
    if (say) { push({ who: "axira", text: c.cancelled }); talkThenListen(c.cancelled); }
  };

  const handle = (said: string) => {
    push({ who: "you", text: said });
    const reply = parseReply(said);
    if (reply === "end") { if (pendingRef.current) cancelPlan(pendingRef.current, false); push({ who: "axira", text: c.bye }); speak(c.bye, () => close()); return; }
    const pending = pendingRef.current;
    if (pending) {
      if (reply === "yes") { run(pending); return; }
      if (reply === "no") { cancelPlan(pending); return; }
      // Una pregunta («¿cuánto cuesta?», «enséñame los mensajes») no cancela el plan: se contesta y el plan sigue esperando.
      pendingRef.current = null; setPendingId(null);
      respond(said, pending);
      return;
    }
    if (reply === "yes" || reply === "no") { push({ who: "axira", text: c.idleAsk }); talkThenListen(c.idleAsk); return; }
    respond(said);
  };

  // ---------- Abrir y cerrar ----------
  const renew = async () => {
    if (!onRenew) return;
    setRenewing(true); setRenewMsg("");
    const r: { url?: string; error?: string } = await onRenew().catch(() => ({ error: lang === "en" ? "Couldn't open checkout." : "No se pudo abrir el pago." }));
    if (r.url) { window.location.href = r.url; return; }
    setRenewing(false); setRenewMsg(r.error ?? "");
  };
  const start = async () => {
    openRef.current = true; setOpen(true); missesRef.current = 0;
    setView((v) => (v === "mini" ? "mini" : "panel"));
    if (locked) { speak(c.renewSay); return; }
    // Hablar ANTES de cualquier espera: los teléfonos solo dejan sonar la voz si empieza con el toque de la persona.
    window.speechSynthesis?.getVoices(); // algunos navegadores cargan las voces tarde
    if (!logRef.current.length) push({ who: "axira", text: c.hello });
    talkThenListen(c.hello);
    if (acc?.state === "new" && onFirstUse) { const next = await onFirstUse(); if (next) setAcc(next); }
  };
  const close = () => { openRef.current = false; stopDuplex(); recRef.current?.abort(); shush(); pendingRef.current = null; setPendingId(null); setPhase("idle"); setOpen(false); setView("button"); remember(""); pipWin?.close(); };
  const micTap = () => {
    if (!openRef.current) { start(); return; }
    // Solo «para» si de verdad hay un micrófono abierto; si no (p. ej. después de «No te oí»), vuelve a escuchar.
    if ((phase === "listening" || phase === "confirming") && hearingRef.current) { recRef.current?.stop(); return; }
    // Tocar mientras habla = interrumpirla y escuchar enseguida.
    stopDuplex(); shush(); missesRef.current = 0; setTimeout(listen, 150);
  };
  // Vista pequeña que se queda en pantalla: se recuerda en este equipo y se abre con /prospectos/simple?axira=voz.
  const remember = (v: string) => { try { if (v) localStorage.setItem("axira-voz-vista", v); else localStorage.removeItem("axira-voz-vista"); } catch { /* sin almacenamiento */ } };
  const minimize = () => { setView("mini"); remember("mini"); };
  const expand = () => { setView("panel"); remember(""); };
  useEffect(() => {
    let saved = "";
    try { saved = localStorage.getItem("axira-voz-vista") ?? ""; } catch { /* */ }
    const wants = new URLSearchParams(window.location.search).get("axira") === "voz";
    const t = setTimeout(() => {
      if (saved === "mini" || wants) setView("mini");
      setPipOk("documentPictureInPicture" in window);
    }, 0);
    return () => clearTimeout(t);
  }, []);
  // Ventana aparte (computadora con Chrome o Edge): queda encima de las demás aplicaciones.
  const popOut = async () => {
    const dpip = (window as unknown as { documentPictureInPicture?: { requestWindow: (o: { width: number; height: number }) => Promise<Window> } }).documentPictureInPicture;
    if (!dpip) return;
    try {
      const w = await dpip.requestWindow({ width: 380, height: 560 });
      for (const sheet of Array.from(document.styleSheets)) {
        try { const st = w.document.createElement("style"); st.textContent = Array.from(sheet.cssRules).map((r) => r.cssText).join("\n"); w.document.head.appendChild(st); }
        catch { if (sheet.href) { const l = w.document.createElement("link"); l.rel = "stylesheet"; l.href = sheet.href; w.document.head.appendChild(l); } }
      }
      w.document.body.className = "axv-pip-body";
      w.addEventListener("pagehide", () => setPipWin(null));
      setPipWin(w); setView("panel");
    } catch { /* el navegador no la permitió */ }
  };

  const lastAxira = [...log].reverse().find((e) => e.who === "axira")?.text ?? "";
  const mini = <div className="axv-mini" role="dialog" aria-label={c.open}>
    <button type="button" className={`axv-orb ${open ? phase : "idle"}`} onClick={locked ? expand : micTap} aria-label={c.tapTalk} />
    <div className="axv-mini-text"><strong>{open ? (locked ? c.renewTitle : c.phase[phase]) : c.tapTalk}</strong>{lastAxira && open && <span>{lastAxira.slice(0, 90)}{lastAxira.length > 90 ? "…" : ""}</span>}</div>
    {pendingId !== null && <span className="axv-mini-yn">
      <button type="button" className="ok" onClick={() => { recRef.current?.abort(); shush(); run(pendingId); }}>{c.yes}</button>
      <button type="button" onClick={() => { recRef.current?.abort(); cancelPlan(pendingId); }}>{c.no}</button></span>}
    <button type="button" className="axv-mini-btn" onClick={expand} aria-label={c.expand} title={c.expand}>⤢</button>
    <button type="button" className="axv-mini-btn" onClick={close} aria-label={c.close} title={c.close}>✕</button>
  </div>;
  const panel = <div className={`axv-panel${pipWin ? " in-pip" : ""}${solo ? " solo" : ""}`} role="dialog" aria-label={c.open}>
      <header className="axv-head">
        <span className={`axv-orb ${phase}`} aria-hidden="true"><i /><i /><i /></span>
        <div><strong>{c.title}{chip && !locked && <small className="axv-chip">{chip}</small>}</strong><span aria-live="polite">{locked ? c.renewTitle : c.phase[phase]}</span></div>
        {phase === "speaking" && <button type="button" onClick={hush}>{c.hush}</button>}
        {!pipWin && <button type="button" onClick={minimize} title={c.mini} aria-label={c.mini}>—</button>}
        {!pipWin && pipOk && <button type="button" onClick={popOut} title={c.pip} aria-label={c.pip}>⧉</button>}
        <button type="button" onClick={close} title={c.close} aria-label={c.close}>✕</button>
      </header>
      {locked ? <div className="axv-renew">
        <h3>{c.renewTitle}</h3><p>{c.renewText(price)}</p>
        <button type="button" className="axv-renew-btn" disabled={renewing} onClick={renew}>{renewing ? c.renewing : c.renewBtn(price)}</button>
        {renewMsg && <p className="axv-hint">{renewMsg}</p>}
        {demoAccess && <button type="button" className="axv-sim" onClick={() => { setAcc({ state: "trial", usable: true, daysLeft: 30, endsAt: null }); setRenewMsg(""); }}>{c.simBack}</button>}
      </div> : <>
      <div className="axv-log">
        {log.map((e) => <div key={e.id} className={`axv-msg ${e.who}`}>
          <p>{e.who === "you" ? <><strong>{c.you}:</strong> {e.text}</> : e.text}</p>
          {e.review?.results.map((r, i) => r.kind !== "plan" && e.review!.results.length > 1 ? null : r.kind === "plan" && r.steps.length > 0 ? <div key={i} className="axv-plan">
            <ul>{r.steps.map((s, j) => <li key={j}><label>
              <input type="checkbox" disabled={e.status !== "open"} checked={e.review!.picked[i][j]} onChange={(ev) => patch(e.id, { review: { ...e.review!, picked: e.review!.picked.map((row, ri) => ri === i ? row.map((v, rj) => rj === j ? ev.target.checked : v) : row) } })} />
              <span>{s.label}{s.contactsClient && <em> · {lang === "en" ? "messages the client" : "le escribe al cliente"}</em>}</span></label></li>)}</ul>
            {[...r.warnings, ...e.review!.extra[i]].map((w, k) => <small key={k}>⚠ {w}</small>)}
            {e.status === "open" && <div className="axv-plan-actions">
              <button type="button" className="ok" disabled={!e.review!.picked.flat().some(Boolean)} onClick={() => { recRef.current?.abort(); shush(); run(e.id); }}>✓ {c.approve}</button>
              <button type="button" onClick={() => { recRef.current?.abort(); cancelPlan(e.id); }}>{c.cancel}</button></div>}
          </div> : r.kind === "answer" && (r.lines.length > 0 || r.contacts?.length) ? <div key={i}>
            {r.lines.length > 0 && <ul className="axv-lines">{r.lines.map((l, k) => <li key={k}>{l}</li>)}</ul>}
            {r.contacts?.length ? (onViewList && !pipWin && r.contacts.length >= 3
              ? <button type="button" className="acl-view" onClick={() => { minimize(); onViewList(); }}>{lang === "en" ? `See the list on screen (${r.contacts.length})` : `Ver la lista en la pantalla (${r.contacts.length})`} ↓</button>
              : <AxiraContactList contacts={r.contacts} lang={lang} onOpen={onOpenContact && !pipWin ? (id) => { minimize(); onOpenContact(id); } : undefined} />) : null}
          </div> : null)}
          {e.outcome && <ul className="axv-outcome">{e.outcome.map((o, k) => <li key={k} className={o.ok ? "ok" : "bad"}>{o.ok ? "✓" : "✗"} {o.message}</li>)}</ul>}
        </div>)}
        <div ref={listEnd} />
      </div>
      {hint && <p className="axv-hint">{hint}</p>}
      <label className="axv-barge"><input type="checkbox" checked={bargeOn} onChange={toggleBarge} /> {c.barge}</label>
      <form className="axv-input" onSubmit={(e) => { e.preventDefault(); const t = typed.trim(); if (!t) return; setTyped(""); recRef.current?.abort(); shush(); handle(t); }}>
        <button type="button" className={`axv-mic ${phase === "listening" || phase === "confirming" ? "on" : ""}`} onClick={micTap} aria-label="Micrófono">🎤</button>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={c.type} aria-label={c.type} />
        <button type="submit" className="axv-send">{c.send}</button>
      </form>
      </>}
      {note && <p className="axv-note">{note}{demoAccess && !locked && <> · <button type="button" className="axv-sim" onClick={() => { recRef.current?.abort(); shush(); pendingRef.current = null; setPendingId(null); setAcc({ state: "expired", usable: false, daysLeft: 0, endsAt: null }); setPhase("idle"); }}>{c.simEnd}</button></>}</p>}
  </div>;

  let body: ReactNode = null;
  if (pipWin) body = <div className="axv-mini axv-pip-note"><span className="axv-orb small" /><strong>{c.pipOn}</strong><button type="button" className="axv-mini-btn" onClick={() => pipWin.close()}>{c.pipBack}</button></div>;
  else if (view === "mini") body = mini;
  else if (view === "panel") body = panel;
  else if (solo) body = <section className="axv-solo" aria-label={c.open}>
    <button type="button" className="axv-bigorb" onClick={start} aria-label={c.open}><span className="axv-orb idle" aria-hidden="true"><i /><i /><i /></span></button>
    <h1>{c.soloTitle}</h1><p>{c.soloSub}</p>{chip && <small className={locked ? "axv-chip lock" : "axv-chip"}>{chip}</small>}
    <a className="axv-solo-link" href="/prospectos/simple">{c.openCrm}</a>
  </section>;
  else body = <button type="button" className={`axv-bigorb${floating ? " floating" : ""}`} onClick={start} aria-label={c.open} title={c.open}>
    <span className="axv-orb idle" aria-hidden="true"><i /><i /><i /></span>
    <span className="axv-bigorb-label">Axira{chip && <small className={locked ? "axv-chip lock" : "axv-chip"}>{chip}</small>}</span></button>;
  // La ventana de Axira (y su barra pequeña) se pintan directo en <body>: así ningún efecto 3D ni tarjeta del CRM
  // puede quedar encima de ella ni moverla (antes la lista del CRM se veía por encima de la conversación).
  const floatingView = !pipWin && (view === "panel" || view === "mini");
  return <>{floatingView && host ? createPortal(body, host) : body}{pipWin && createPortal(panel, pipWin.document.body)}</>;
}
