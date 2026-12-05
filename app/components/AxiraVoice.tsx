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
import "./axira-voice.css";

export type VoiceResult = ReturnType<typeof interpretCommand>[number];
export type VoiceReview = { results: VoiceResult[]; picked: boolean[][]; extra: string[][] };
export type VoiceOutcome = { ok: boolean; message: string }[];
export type VoiceAccess = AccessState;
type Phase = "idle" | "listening" | "thinking" | "speaking" | "confirming" | "working";
type Entry = { id: number; who: "you" | "axira"; text: string; review?: VoiceReview; status?: "open" | "working" | "done" | "cancelled"; outcome?: VoiceOutcome };

const T = {
  es: {
    open: "Hablar con Axira", title: "Axira", close: "Cerrar", hush: "Callar", type: "O escríbelo aquí…", send: "Enviar",
    hello: "Hola, soy Axira. ¿Qué necesitas?", bye: "Aquí estoy cuando me necesites.", plan: "Esto es lo que voy a hacer:", ask: "¿Lo hago?",
    client: "Ojo: esto le llega al cliente.", done: "Listo, ya está hecho.", partial: "Hice una parte. Esto no se pudo:", none: "No se pudo:",
    cancelled: "Está bien, no hice nada.", dropped: "Dejé lo anterior sin hacer.", nothing: "Eso no lo puedo hacer desde aquí.",
    unknownTail: (a: string, b: string) => `Puedes decirme, por ejemplo: ${a}. O: ${b}.`, more: (n: number) => `y ${n} más; los tienes en pantalla.`,
    noMic: "Este navegador no deja dictar. Puedes escribirme abajo.", miss: "No te oí. Toca el micrófono cuando quieras hablar.",
    phase: { idle: "Toca el micrófono para hablar", listening: "Te escucho…", thinking: "Pensando…", speaking: "Axira está hablando", confirming: "¿Lo hago? Di «sí» o «no»", working: "Haciéndolo…" },
    idleAsk: "No tengo nada pendiente. ¿Qué necesitas?",
    approve: "Aprobar", cancel: "Cancelar", you: "Tú", sayYes: "Di «sí» para hacerlo o «no» para dejarlo.",
    renewTitle: "Terminó tu prueba gratis", renewText: (p: string) => `Para seguir hablándole al CRM, renueva «Hablar con Axira» por ${p} al mes (más IVU). Pagas en la página segura de Stripe y puedes cancelar cuando quieras.`,
    renewBtn: (p: string) => `Renovar ahora · ${p}/mes`, renewing: "Abriendo el pago seguro…", simEnd: "Ver cómo se ve cuando termina la prueba", simBack: "Volver a la prueba",
    renewSay: "Tu prueba gratis terminó. Toca Renovar para seguir usándome.",
    mini: "Minimizar", expand: "Abrir completo", pip: "Ventana aparte", pipOn: "Axira está en una ventana aparte", pipBack: "Traerla aquí",
    tapTalk: "Toca para hablar", yes: "Sí", no: "No",
  },
  en: {
    open: "Talk to Axira", title: "Axira", close: "Close", hush: "Stop", type: "Or type it here…", send: "Send",
    hello: "Hi, I'm Axira. What do you need?", bye: "I'm here whenever you need me.", plan: "Here's what I'll do:", ask: "Should I do it?",
    client: "Heads up: this reaches the client.", done: "Done.", partial: "I did part of it. This failed:", none: "This failed:",
    cancelled: "Okay, I didn't do anything.", dropped: "I left the previous request undone.", nothing: "I can't do that from here.",
    unknownTail: (a: string, b: string) => `You can say, for example: ${a}. Or: ${b}.`, more: (n: number) => `and ${n} more on screen.`,
    noMic: "This browser can't take dictation. You can type below.", miss: "I didn't hear you. Tap the mic when you want to talk.",
    phase: { idle: "Tap the mic to talk", listening: "Listening…", thinking: "Thinking…", speaking: "Axira is speaking", confirming: "Should I do it? Say “yes” or “no”", working: "Working on it…" },
    idleAsk: "Nothing is pending. What do you need?",
    approve: "Approve", cancel: "Cancel", you: "You", sayYes: "Say “yes” to do it or “no” to skip it.",
    renewTitle: "Your free trial ended", renewText: (p: string) => `To keep talking to your CRM, renew “Talk to Axira” for ${p} a month (plus tax). You pay on Stripe's secure page and can cancel anytime.`,
    renewBtn: (p: string) => `Renew now · ${p}/mo`, renewing: "Opening secure checkout…", simEnd: "See what happens when the trial ends", simBack: "Back to the trial",
    renewSay: "Your free trial ended. Tap Renew to keep using me.",
    mini: "Minimize", expand: "Open full", pip: "Pop out", pipOn: "Axira is in a separate window", pipBack: "Bring it back",
    tapTalk: "Tap to talk", yes: "Yes", no: "No",
  },
};

type Rec = { lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean; start: () => void; stop: () => void; abort: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error?: string }) => void) | null };

export default function AxiraVoice({ lang = "es", interpret, execute, examples, note, floating = true, access, onFirstUse, onRenew, demoAccess = false }: {
  lang?: "es" | "en"; interpret: (text: string) => VoiceReview | Promise<VoiceReview>; execute: (review: VoiceReview) => Promise<VoiceOutcome>;
  examples: string[]; note?: string; floating?: boolean;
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
  useEffect(() => () => { openRef.current = false; recRef.current?.abort(); if (typeof window !== "undefined") window.speechSynthesis?.cancel(); }, []);

  const seq = useRef(0);
  const push = (e: Omit<Entry, "id">) => { seq.current += 1; const id = seq.current; setLog((l) => [...l, { ...e, id }].slice(-30)); return id; };
  const patch = (id: number, p: Partial<Entry>) => setLog((l) => l.map((e) => e.id === id ? { ...e, ...p } : e));

  // ---------- Hablar ----------
  const pickVoice = () => pickSharedVoice(window.speechSynthesis?.getVoices() ?? [], lang) as SpeechSynthesisVoice | null;
  const speak = (text: string, after?: () => void) => {
    const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
    const say = speakable(text, lang);
    if (!synth || !say) { after?.(); return; }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(say);
    const v = pickVoice(); if (v) u.voice = v;
    u.lang = v?.lang ?? (lang === "en" ? "en-US" : "es-US"); u.rate = 1.04; u.pitch = 1.05;
    let doneOnce = false;
    const finish = () => { if (doneOnce) return; doneOnce = true; if (openRef.current) after?.(); };
    u.onend = finish; u.onerror = finish;
    setPhase("speaking");
    synth.speak(u);
  };
  const hush = () => { window.speechSynthesis?.cancel(); setPhase(pendingRef.current ? "confirming" : "idle"); };

  // ---------- Escuchar ----------
  const listen = () => {
    if (!openRef.current) return;
    const W = window as unknown as Record<string, unknown>;
    const Ctor = (W.SpeechRecognition ?? W.webkitSpeechRecognition) as (new () => Rec) | undefined;
    if (!Ctor) { setHint(c.noMic); setPhase(pendingRef.current ? "confirming" : "idle"); return; }
    recRef.current?.abort();
    const rec = new Ctor();
    rec.lang = lang === "en" ? "en-US" : "es-PR"; rec.interimResults = false; rec.maxAlternatives = 1; rec.continuous = false;
    heardRef.current = false;
    rec.onresult = (e) => { const said = e.results[0]?.[0]?.transcript?.trim() ?? ""; if (said) { heardRef.current = true; missesRef.current = 0; handle(said); } };
    rec.onerror = (e) => { if (e.error === "not-allowed" || e.error === "service-not-allowed") { setHint(c.noMic); heardRef.current = true; setPhase("idle"); } };
    rec.onend = () => {
      if (heardRef.current || !openRef.current) return;
      missesRef.current += 1;
      if (missesRef.current < 2) listen(); else { setHint(c.miss); setPhase(pendingRef.current ? "confirming" : "idle"); }
    };
    recRef.current = rec; setHint(""); setPhase(pendingRef.current ? "confirming" : "listening");
    try { rec.start(); } catch { setPhase("idle"); }
  };
  const talkThenListen = (text: string) => speak(text, listen);

  // ---------- Entender y responder ----------
  const describe = (r: VoiceResult) => {
    if (r.kind === "unknown") return `${r.title}. ${r.lines.length ? c.unknownTail(examples[0] ?? "", examples[1] ?? "") : ""}`;
    if (r.kind === "answer" && /[.?!]$/.test(r.title.trim())) return r.title; // respuesta de la IA: ya viene redactada para decirla
    if (r.kind === "answer") return `${r.title}. ${r.lines.slice(0, 4).join(". ")}${r.lines.length > 4 ? `, ${c.more(r.lines.length - 4)}` : ""}`;
    return "";
  };
  const respond = async (text: string) => {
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
      spoken.push(`${c.plan} ${(chosen.length ? chosen : r.steps).map((s) => s.label).join(". ")}. ${warn.join(" ")} ${r.steps.some((s) => s.contactsClient) ? c.client : ""} ${chosen.length ? c.ask : c.sayYes}`);
    });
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
      cancelPlan(pending, false); push({ who: "axira", text: c.dropped });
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
    if (acc?.state === "new" && onFirstUse) { const next = await onFirstUse(); if (next) setAcc(next); }
    window.speechSynthesis?.getVoices(); // algunos navegadores cargan las voces tarde
    if (!logRef.current.length) push({ who: "axira", text: c.hello });
    talkThenListen(c.hello);
  };
  const close = () => { openRef.current = false; recRef.current?.abort(); window.speechSynthesis?.cancel(); pendingRef.current = null; setPendingId(null); setPhase("idle"); setOpen(false); setView("button"); remember(""); pipWin?.close(); };
  const micTap = () => {
    if (!openRef.current) { start(); return; }
    if (phase === "listening" || phase === "confirming") { recRef.current?.stop(); return; }
    window.speechSynthesis?.cancel(); missesRef.current = 0; listen();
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
      <button type="button" className="ok" onClick={() => { recRef.current?.abort(); window.speechSynthesis?.cancel(); run(pendingId); }}>{c.yes}</button>
      <button type="button" onClick={() => { recRef.current?.abort(); cancelPlan(pendingId); }}>{c.no}</button></span>}
    <button type="button" className="axv-mini-btn" onClick={expand} aria-label={c.expand} title={c.expand}>⤢</button>
    <button type="button" className="axv-mini-btn" onClick={close} aria-label={c.close} title={c.close}>✕</button>
  </div>;
  const panel = <div className={`axv-panel${pipWin ? " in-pip" : ""}`} role="dialog" aria-label={c.open}>
      <header className="axv-head">
        <span className={`axv-orb ${phase}`} aria-hidden="true" />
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
          {e.review?.results.map((r, i) => r.kind === "plan" && r.steps.length > 0 ? <div key={i} className="axv-plan">
            <ul>{r.steps.map((s, j) => <li key={j}><label>
              <input type="checkbox" disabled={e.status !== "open"} checked={e.review!.picked[i][j]} onChange={(ev) => patch(e.id, { review: { ...e.review!, picked: e.review!.picked.map((row, ri) => ri === i ? row.map((v, rj) => rj === j ? ev.target.checked : v) : row) } })} />
              <span>{s.label}{s.contactsClient && <em> · {lang === "en" ? "messages the client" : "le escribe al cliente"}</em>}</span></label></li>)}</ul>
            {[...r.warnings, ...e.review!.extra[i]].map((w, k) => <small key={k}>⚠ {w}</small>)}
            {e.status === "open" && <div className="axv-plan-actions">
              <button type="button" className="ok" disabled={!e.review!.picked.flat().some(Boolean)} onClick={() => { recRef.current?.abort(); window.speechSynthesis?.cancel(); run(e.id); }}>✓ {c.approve}</button>
              <button type="button" onClick={() => { recRef.current?.abort(); cancelPlan(e.id); }}>{c.cancel}</button></div>}
          </div> : r.kind === "answer" && r.lines.length > 0 ? <ul key={i} className="axv-lines">{r.lines.map((l, k) => <li key={k}>{l}</li>)}</ul> : null)}
          {e.outcome && <ul className="axv-outcome">{e.outcome.map((o, k) => <li key={k} className={o.ok ? "ok" : "bad"}>{o.ok ? "✓" : "✗"} {o.message}</li>)}</ul>}
        </div>)}
        <div ref={listEnd} />
      </div>
      {hint && <p className="axv-hint">{hint}</p>}
      <form className="axv-input" onSubmit={(e) => { e.preventDefault(); const t = typed.trim(); if (!t) return; setTyped(""); recRef.current?.abort(); window.speechSynthesis?.cancel(); handle(t); }}>
        <button type="button" className={`axv-mic ${phase === "listening" || phase === "confirming" ? "on" : ""}`} onClick={micTap} aria-label="Micrófono">🎤</button>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={c.type} aria-label={c.type} />
        <button type="submit" className="axv-send">{c.send}</button>
      </form>
      </>}
      {note && <p className="axv-note">{note}{demoAccess && !locked && <> · <button type="button" className="axv-sim" onClick={() => { recRef.current?.abort(); window.speechSynthesis?.cancel(); pendingRef.current = null; setPendingId(null); setAcc({ state: "expired", usable: false, daysLeft: 0, endsAt: null }); setPhase("idle"); }}>{c.simEnd}</button></>}</p>}
  </div>;

  let body: ReactNode = null;
  if (pipWin) body = <div className="axv-mini axv-pip-note"><span className="axv-orb small" /><strong>{c.pipOn}</strong><button type="button" className="axv-mini-btn" onClick={() => pipWin.close()}>{c.pipBack}</button></div>;
  else if (view === "mini") body = mini;
  else if (view === "panel") body = panel;
  else body = <button type="button" className={`axv-launch${floating ? " floating" : ""}`} onClick={start} aria-label={c.open}>
    <span className="axv-orb small" aria-hidden="true" /><span>🎙️ {c.open}{chip && <small className={locked ? "axv-chip lock" : "axv-chip"}>{chip}</small>}</span></button>;
  return <>{body}{pipWin && createPortal(panel, pipWin.document.body)}</>;
}
