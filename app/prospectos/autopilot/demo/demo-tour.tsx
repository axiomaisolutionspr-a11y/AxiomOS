"use client";
// Recorrido interactivo de AxiomOS Autopilot con datos de demostración.
// Todo ocurre en el navegador: no envía mensajes, no hace llamadas y no escribe en la base de datos.
// Las respuestas de precios de Axira sí usan el catálogo real publicado (lo pasa la página del servidor).
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { answerFromCatalog, money, relevantKnowledge, wantsHuman } from "../../../lib/axira-catalog-policy.js";
import { analyzeConversation, answerBrain, brainAllowance } from "../../../lib/axiomos-brain.js";
import type { Lang } from "../i18n";
import {
  CALLS, CLIENT_REPLIES, CONVERSATIONS, FOLLOWUPS, PROSPECTS, STAGES, demoText, pick,
  type DemoCall, type DemoConversation, type DemoFollowup, type DemoProspect, type Stage,
} from "./demo-data";
import { VENTAS_APPOINTMENTS, VENTAS_CALLS, VENTAS_CONVERSATIONS, VENTAS_FOLLOWUPS, VENTAS_INVENTORY, VENTAS_PROSPECTS, VENTAS_REPLIES, VENTAS_TEXT,
  VENTAS_SILENCE_HOURS, VENTAS_SOURCES, type Appointment, type InventoryItem } from "./demo-ventas";
import { LEAD_TIERS, nextQualifyingQuestion, scoreLead, summarizeLeads } from "../../../lib/lead-quality.js";
import { BASIC_LIMITS, METERS, alertsCrossed, estimateInvoice, meterStatus } from "../../../lib/axira-usage.js";
import { COMMAND_EXAMPLES, dayLabel, interpretCommand, minutesToTime, timeToMinutes } from "../../../lib/crm-commands.js";
import AxiraVoice, { type VoiceOutcome, type VoiceReview } from "../../../components/AxiraVoice";
type CmdResult = ReturnType<typeof interpretCommand>[number];
type CmdContext = Parameters<typeof interpretCommand>[1];

export type Profile = "axiomai" | "ventas";
type L2 = { es: string; en: string };
// Datos del perfil activo (una página muestra un solo perfil).
const DEFAULT_DATA = { prospects: PROSPECTS, conversations: CONVERSATIONS, replies: CLIENT_REPLIES as Record<string, L2[]>, followups: FOLLOWUPS, calls: CALLS,
  inventory: [] as InventoryItem[], appointments: [] as Appointment[] };
const VENTAS_DATA = { prospects: VENTAS_PROSPECTS, conversations: VENTAS_CONVERSATIONS, replies: VENTAS_REPLIES, followups: VENTAS_FOLLOWUPS, calls: VENTAS_CALLS,
  inventory: VENTAS_INVENTORY, appointments: VENTAS_APPOINTMENTS };
let DATA = DEFAULT_DATA;
let PROFILE: Profile = "axiomai";
function profileText(lang: Lang) {
  const base = demoText(lang);
  if (PROFILE !== "ventas") return { ...base, quickPriceQuestion: lang === "en" ? "How much is AxiomOS Basic?" : "¿Cuánto cuesta AxiomOS Básico?", agenda: VENTAS_TEXT[lang].agenda, inventory: VENTAS_TEXT[lang].inventory,
    quality: VENTAS_TEXT[lang].quality, usage: VENTAS_TEXT[lang].usage,
    sections: { ...base.sections, agenda: VENTAS_TEXT[lang].agenda.title, inventario: VENTAS_TEXT[lang].inventory.title, filtro: VENTAS_TEXT[lang].quality.section, consumo: VENTAS_TEXT[lang].usage.section, axira: AX[lang].section } };
  const v = VENTAS_TEXT[lang];
  return { ...base, ...v, sim: { ...base.sim, ...v.sim }, sections: { ...base.sections, agenda: v.agenda.title, inventario: v.inventory.title, filtro: v.quality.section, consumo: v.usage.section, axira: AX[lang].section } };
}

type Catalog = { status?: string; items: unknown[]; knowledge: unknown[] };
const ALL_SECTIONS = ["inicio", "conversaciones", "filtro", "prospectos", "agenda", "inventario", "seguimientos", "llamadas", "campanas", "panel", "consumo", "brain", "axira", "actividad"] as const;
type Section = typeof ALL_SECTIONS[number];
const sectionsFor = (p: Profile): readonly Section[] => p === "ventas" ? ALL_SECTIONS : ALL_SECTIONS.filter((s) => s !== "agenda" && s !== "inventario" && s !== "filtro" && s !== "consumo");
const tourFor = (p: Profile): Section[] => sectionsFor(p).filter((s) => s !== "inicio" && s !== "actividad" && s !== "axira");

type Extra = { from: "agent" | "axira" | "client" | "system"; text: string };
type Thread = DemoConversation & { transferred?: boolean; extra: Extra[]; replies: number };

function initialState() {
  // Cada contacto tiene su conversación (vacía si no trae mensajes de ejemplo).
  const threads: Thread[] = DATA.prospects.map((p) => {
    const c = DATA.conversations.find((x) => x.prospectId === p.id);
    return { prospectId: p.id, unread: c?.unread ?? 0, messages: c?.messages ?? [], extra: [], replies: 0 };
  });
  return {
    prospects: DATA.prospects.map((p) => ({ ...p })),
    threads,
    followups: DATA.followups.map((f) => ({ ...f })),
    calls: DATA.calls.map((c) => ({ ...c })) as DemoCall[],
    inventory: DATA.inventory.map((i) => ({ ...i })),
    appointments: DATA.appointments.map((a) => ({ ...a })),
    notes: {} as Record<string, string[]>,
    manualTiers: {} as Record<string, LeadTier>,
    usage: { axira_responses: 312, call_minutes: 74, axira_voice_minutes: 18, brain_questions: 23, meta_service_messages: 312 } as Record<string, number>,
    usageAlerts: [] as string[],
    overageMode: "seguir" as "seguir" | "pausar",
    campaigns: [] as Array<{ name: string; recipients: number }>,
    // Axira por canal: contesta sola (on) y seguimiento automático (follow). Llamadas se controla en la central telefónica.
    channels: { whatsapp: { on: true, follow: false }, messenger: { on: true, follow: false }, instagram: { on: true, follow: false }, web: { on: true, follow: false } } as Record<string, { on: boolean; follow: boolean }>,
    log: [] as string[],
  };
}

export default function DemoTour({ lang, catalog, profile = "axiomai" }: { lang: Lang; catalog: Catalog; profile?: Profile }) {
  PROFILE = profile;
  DATA = profile === "ventas" ? VENTAS_DATA : DEFAULT_DATA;
  const SECTIONS = sectionsFor(profile);
  const TOUR = tourFor(profile);
  const t = profileText(lang);
  const [section, setSection] = useState<Section>("inicio");
  const [state, setState] = useState(initialState);
  const [selected, setSelected] = useState<string>(DATA.conversations[0].prospectId);
  const [opened, setOpened] = useState(false);
  const [calling, setCalling] = useState<string | null>(null); // contacto en llamada simulada

  // Sincroniza la sección con el ancla de la dirección (#conversaciones, etc.).
  useEffect(() => {
    const read = () => {
      const h = window.location.hash.slice(1) as Section;
      if ((SECTIONS as readonly string[]).includes(h)) setSection(h);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const go = (s: Section) => {
    setSection(s);
    history.replaceState(null, "", `#${s}`);
    document.getElementById("demo-top")?.scrollIntoView({ block: "start" });
  };
  const log = (line: string) => setState((st) => ({ ...st, log: [line, ...st.log].slice(0, 40) }));
  const prospect = (id: string) => state.prospects.find((p) => p.id === id)!;
  // Tocar un contacto en cualquier sección abre su conversación.
  const openContact = (id: string) => {
    setSelected(id);
    setOpened(true);
    setState((st) => ({ ...st, threads: st.threads.map((th) => th.prospectId === id ? { ...th, unread: 0 } : th) }));
    go("conversaciones");
  };

  const tourIndex = TOUR.indexOf(section);
  const unread = state.threads.reduce((n, th) => n + th.unread, 0);
  const overdue = state.followups.filter((f) => !f.done && f.dueInHours < 0).length;

  return <div id="demo-top" className="grid gap-5 scroll-mt-4">
    <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
      <p className="text-xs font-bold tracking-widest">{t.badge}</p>
      <p className="mt-1 text-sm">{t.intro} {t.realPrices}</p>
    </section>

    <CommandBar t={t} lang={lang} state={state} setState={setState} log={log} go={go} />
    <AxiraLiveDemo lang={lang} state={state} />

    <nav aria-label={t.title} className="flex gap-2 overflow-x-auto">
      {SECTIONS.map((s) => <button key={s} type="button" aria-current={section === s ? "page" : undefined} onClick={() => go(s)}
        className={`shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold ${section === s ? "bg-blue-600 text-white" : "bg-white text-slate-700"}`}>
        {t.sections[s]}{s === "conversaciones" && unread > 0 ? ` · ${unread}` : ""}{s === "seguimientos" && overdue > 0 ? ` · ${overdue}!` : ""}
      </button>)}
    </nav>

    {tourIndex >= 0 && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-blue-50 p-3 text-sm text-blue-900">
      <span><strong>{t.step} {tourIndex + 1}/{TOUR.length}:</strong> {t.tour[tourIndex][1]}</span>
      <span className="flex gap-2">
        {tourIndex > 0 && <button type="button" className="rounded-lg px-3 py-1.5" onClick={() => go(TOUR[tourIndex - 1])}>{t.prev}</button>}
        {tourIndex < TOUR.length - 1 && <button type="button" className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white" onClick={() => go(TOUR[tourIndex + 1])}>{t.next}</button>}
      </span>
    </div>}

    {section === "inicio" && <Start t={t} go={go} tour={TOUR} />}
    {section === "agenda" && <Agenda t={t} lang={lang} state={state} setState={setState} prospect={prospect} log={log} openContact={openContact} />}
    {section === "inventario" && <Inventory t={t} lang={lang} state={state} setState={setState} log={log} openContact={openContact} />}
    {section === "conversaciones" && <Conversations t={t} lang={lang} catalog={catalog} state={state} setState={setState}
      selected={selected} opened={opened} setOpened={setOpened} openContact={openContact} prospect={prospect} log={log} startCall={setCalling} />}
    {section === "filtro" && <LeadFilter t={t} lang={lang} state={state} setState={setState} log={log} openContact={openContact} />}
    {section === "prospectos" && <Prospects t={t} lang={lang} state={state} setState={setState} log={log} openContact={openContact} />}
    {section === "seguimientos" && <Followups t={t} lang={lang} state={state} setState={setState} prospect={prospect} log={log} openContact={openContact} />}
    {section === "llamadas" && <Calls t={t} lang={lang} state={state} prospect={prospect} openContact={openContact} startCall={setCalling} />}
    {calling && <CallScreen t={t} lang={lang} p={prospect(calling)} setState={setState} log={log} close={() => setCalling(null)} />}
    {section === "campanas" && <Campaigns t={t} state={state} setState={setState} log={log} />}
    {section === "panel" && <Dashboard t={t} state={state} unread={unread} overdue={overdue} />}
    {section === "consumo" && <UsagePanel t={t} state={state} setState={setState} log={log} />}
    {section === "axira" && <AxiraPanel lang={lang} t={t} state={state} setState={setState} log={log} openContact={openContact} />}
    {section === "brain" && <BrainDemo t={t} lang={lang} catalog={catalog} state={state} overdue={overdue} log={log} />}
    {section === "actividad" && <Activity t={t} state={state} />}

    <div className="flex justify-end">
      <button type="button" className="rounded-lg px-4 py-2 text-sm" onClick={() => { setState(initialState()); setSelected(DATA.conversations[0].prospectId); setOpened(false); log(t.log.reset); }}>{t.reset}</button>
    </div>
  </div>;
}

type T = ReturnType<typeof profileText>;
type St = ReturnType<typeof initialState>;
type SetSt = Dispatch<SetStateAction<St>>;

function Start({ t, go, tour: TOUR }: { t: T; go: (s: Section) => void; tour: Section[] }) {
  return <section className="grid gap-4">
    <div className="rounded-2xl bg-white p-6 shadow-sm">
      <h2 className="text-2xl font-bold">{t.title}</h2>
      <ol className="mt-4 grid gap-3 sm:grid-cols-2">
        {t.tour.map(([title, text], i) => <li key={title} className="fx-card rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-bold text-blue-700">{t.step} {i + 1}</p>
          <h3 className="mt-1 font-semibold">{title}</h3>
          <p className="mt-1 text-sm text-slate-600">{text}</p>
          <button type="button" className="mt-3 rounded-lg px-3 py-1.5 text-sm" onClick={() => go(TOUR[i])}>{t.go} →</button>
        </li>)}
      </ol>
      <button type="button" className="mt-5 rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white" onClick={() => go(TOUR[0])}>{t.startTour}</button>
    </div>
    <div className="rounded-2xl bg-white p-6 shadow-sm">
      <h2 className="text-lg font-bold">{t.statusTitle}</h2>
      <ul className="mt-3 grid gap-2 text-sm">
        {t.status.map(([label, ok]) => <li key={label} className="fx-card flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3">
          <span>{label}</span>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${ok ? "bg-green-100 text-green-950" : "bg-amber-100 text-amber-900"}`}>{ok ? t.connected : t.integration}</span>
        </li>)}
      </ul>
    </div>
  </section>;
}

function suggestion(catalog: Catalog, lang: Lang, message: string, t: T) {
  const fromCatalog = answerFromCatalog(catalog, { message, language: lang, channel: "whatsapp" }) as { reply: string } | null;
  if (fromCatalog) return { text: fromCatalog.reply, source: t.suggestionFromCatalog, handoff: false };
  if (wantsHuman(message)) return { text: t.handoffReply, source: t.suggestionHandoff, handoff: true };
  const k = relevantKnowledge(catalog, message, { language: lang }) as Array<{ answer: string }>;
  if (k.length) return { text: k[0].answer, source: t.suggestionFromKnowledge, handoff: false };
  return { text: t.handoffReply, source: t.noSuggestion, handoff: true };
}

function Conversations({ t, lang, catalog, state, setState, selected, opened, setOpened, openContact, prospect, log, startCall }: {
  t: T; lang: Lang; catalog: Catalog; state: St; setState: SetSt; selected: string; opened: boolean; setOpened: (v: boolean) => void;
  openContact: (id: string) => void; prospect: (id: string) => DemoProspect; log: (l: string) => void; startCall: (id: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("");
  const [adviceFor, setAdvice] = useState<{ id: string; data: ReturnType<typeof analyzeConversation> } | null>(null);
  const advice = adviceFor?.id === selected ? adviceFor.data : null; // al cambiar de contacto no se muestra el consejo anterior
  const [typing, setTyping] = useState<string | null>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);
  const thread = state.threads.find((th) => th.prospectId === selected)!;
  const p = prospect(selected);
  const all: Extra[] = [...thread.messages.map((m) => ({ from: m.from, text: pick(m.text, lang) })), ...thread.extra];
  const lastClientText = [...all].reverse().find((m) => m.from === "client")?.text ?? "";
  const sug = suggestion(catalog, lang, lastClientText, t);
  const lastReal = [...all].reverse().find((m) => m.from !== "system");
  const waiting = lastReal?.from === "client";
  const priceReply = suggestion(catalog, lang, t.quickPriceQuestion, t).text;
  const paused = state.channels[p.channel]?.on === false; // Axira en pausa en este canal: el vendedor contesta

  const push = (id: string, item: Extra, patch: Partial<Thread> = {}) => setState((st) => ({
    ...st, threads: st.threads.map((th) => th.prospectId === id ? { ...th, ...patch, unread: 0, extra: [...th.extra, item] } : th),
  }));
  // Después de responder, el cliente ficticio "escribe" y contesta con la siguiente línea de su guion.
  const clientAnswers = (id: string) => {
    const th = state.threads.find((x) => x.prospectId === id)!;
    const next = DATA.replies[id]?.[th.replies];
    if (!next || th.transferred) return;
    const who = prospect(id).name.split(" ")[0];
    timers.current.push(window.setTimeout(() => setTyping(who), 700));
    timers.current.push(window.setTimeout(() => {
      setTyping(null);
      setState((st) => ({ ...st, threads: st.threads.map((x) => x.prospectId === id
        ? { ...x, replies: x.replies + 1, extra: [...x.extra, { from: "client", text: pick(next, lang) }] } : x) }));
    }, 2300));
  };
  const reply = (from: "agent" | "axira", text: string) => {
    if (!text.trim()) return;
    push(selected, { from, text: text.trim() });
    log(t.log.sent(p.name));
    setDraft("");
    clientAnswers(selected);
  };
  const system = (text: string) => push(selected, { from: "system", text });
  const updateProspect = (patch: Partial<DemoProspect>) =>
    setState((st) => ({ ...st, prospects: st.prospects.map((x) => x.id === p.id ? { ...x, ...patch } : x) }));

  const followup = () => {
    setState((st) => ({ ...st, followups: [...st.followups, { id: `f${Date.now()}`, prospectId: p.id, dueInHours: 24,
      task: { es: t.followupTask, en: t.followupTask }, done: false }] }));
    system(t.sysFollowup); log(t.log.followup(p.name));
  };
  const nextStage = () => {
    const next = STAGES[STAGES.indexOf(p.stage) + 1];
    if (!next) return;
    updateProspect({ stage: next }); system(t.sysStage(t.stages[next])); log(t.log.moved(p.name, t.stages[next]));
  };
  const transfer = () => {
    push(selected, { from: "system", text: t.sysTransfer }, { transferred: true });
    log(t.log.transferred(p.name));
  };
  const toggleConsent = () => {
    updateProspect({ consent: !p.consent });
    system(p.consent ? t.sysOptOut : t.sysOptIn); log(p.consent ? t.log.optOut(p.name) : t.log.optIn(p.name));
  };
  const saveNote = () => {
    if (!note.trim()) return;
    setState((st) => ({ ...st, notes: { ...st.notes, [p.id]: [note.trim(), ...(st.notes[p.id] ?? [])] } }));
    log(t.log.note(p.name)); setNote("");
  };
  const myFollowups = state.followups.filter((f) => f.prospectId === p.id);
  const myCalls = state.calls.filter((c) => c.prospectId === p.id);
  const chip = "shrink-0 whitespace-nowrap rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700";

  return <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
    <div className={`rounded-2xl bg-white p-4 shadow-sm ${opened ? "hidden lg:block" : ""}`}>
      <h2 className="font-bold">{t.inbox}</h2>
      <ul className="mt-3 grid gap-2">
        {state.threads.map((th) => { const pr = prospect(th.prospectId);
          const lastItem = th.extra.at(-1)?.text ?? (th.messages.length ? pick(th.messages.at(-1)!.text, lang) : t.none);
          return <li key={th.prospectId}><button type="button" onClick={() => openContact(th.prospectId)} aria-current={th.prospectId === selected ? "true" : undefined}
            className={`w-full rounded-xl p-3 text-left text-sm ${th.prospectId === selected ? "bg-blue-50" : ""}`}>
            <span className="flex items-center justify-between gap-2"><strong>{pr.name}</strong><span className="text-xs text-slate-500">{t.channels[pr.channel]}</span></span>
            <span className="mt-1 block truncate text-slate-600">{lastItem}</span>
            {th.unread > 0 && <span className="mt-1 inline-block rounded-full bg-blue-600 px-2 py-0.5 text-xs font-bold text-white">{th.unread} {t.unread}</span>}
            {th.transferred && <span className="mt-1 ml-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">{t.transferred}</span>}
          </button></li>; })}
      </ul>
    </div>

    <div className={`grid content-start gap-3 rounded-2xl bg-white p-4 shadow-sm ${opened ? "" : "hidden lg:grid"}`}>
      <button type="button" onClick={() => setOpened(false)} className="w-fit rounded-lg px-2 py-1 text-sm font-semibold text-blue-700 lg:hidden">{t.back}</button>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="font-bold">{p.name}</h2>
          <p className="text-xs text-slate-500">{pick(p.business, lang)} · {t.channels[p.channel]} · ***{p.phoneLast4}</p>
          <p className="mt-1 text-xs"><span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold">{t.stage}: {t.stages[p.stage]}</span>
            <span className="ml-1 text-slate-500">{t.owner}: {p.owner ?? t.unassigned}</span></p></div>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${p.consent ? "bg-green-100 text-green-950" : "bg-red-100 text-red-900"}`}>{p.consent ? t.consentYes : t.consentNo}</span>
      </div>

      <div aria-label={t.actions} className="flex gap-2 overflow-x-auto pb-1">
        <button type="button" className={chip} onClick={() => startCall(p.id)}>{t.call}</button>
        <button type="button" className={chip} onClick={followup}>{t.followup}</button>
        {STAGES.indexOf(p.stage) < STAGES.length - 1 && <button type="button" className={chip} onClick={nextStage}>{t.nextStage}</button>}
        {!p.owner && <button type="button" className={chip} onClick={() => { updateProspect({ owner: t.you }); log(t.log.assigned(p.name)); }}>{t.assignMe}</button>}
        {!thread.transferred && <button type="button" className={chip} onClick={transfer}>{t.transfer}</button>}
        <button type="button" className={chip} onClick={toggleConsent}>{p.consent ? t.optOut : t.optIn}</button>
      </div>

      <ul className="grid max-h-[55vh] gap-2 overflow-y-auto rounded-xl bg-slate-50 p-2">
        {all.map((m, i) => <Bubble key={i} who={m.from} text={m.text} t={t}
          note={i >= thread.messages.length ? (m.from === "client" ? t.clientDemo : m.from === "system" ? undefined : t.notSent) : undefined} />)}
        {typing && <li className="w-fit rounded-xl bg-white px-3 py-2 text-xs italic text-slate-500">{t.typing(typing)}</li>}
      </ul>

      {waiting && !thread.transferred && !typing && <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm">
        {paused && <p className="mb-2 rounded-lg bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">{AX[lang].pausedNote(t.channels[p.channel])}</p>}
        <p className="text-xs font-bold text-blue-700">{t.axiraSuggests} · {sug.source}</p>
        <p className="mt-1 text-blue-900">{sug.text}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="rounded-lg bg-blue-600 px-3 py-2 font-semibold text-white" onClick={() => sug.handoff ? transfer() : reply(paused ? "agent" : "axira", sug.text)}>{sug.handoff ? t.transfer : paused ? AX[lang].sendMine : t.approveSend}</button>
          {!sug.handoff && <button type="button" className="rounded-lg px-3 py-2" onClick={() => setDraft(sug.text)}>{t.edit}</button>}
        </div>
      </div>}

      <button type="button" onClick={() => setAdvice({ id: selected, data: analyzeConversation({ messages: all, language: lang, catalog, name: p.name }) })}
        className="flex w-fit items-center gap-2 rounded-full border border-blue-300 bg-blue-50 px-3 py-1.5 text-sm font-semibold text-blue-800">
        <img src="/axiomos-brain-3d.webp" alt="" width={22} height={22} className="h-5 w-5" />{t.brainAsk}</button>
      {advice && <div className="grid gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
        <p><strong>{t.brainWants}:</strong> {advice.wants}</p>
        <p><strong>{t.brainTone}:</strong> {advice.tone}</p>
        <div><strong>{t.brainReview}:</strong><ul className="ml-4 list-disc">{advice.review.map((r) => <li key={r}>{r}</li>)}</ul></div>
        <p><strong>{t.brainReply}:</strong> {advice.reply}</p>
        <p><strong>{t.brainNext}:</strong> {advice.next}</p>
        <div className="flex flex-wrap gap-2">
          {!thread.transferred && <button type="button" className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white" onClick={() => { setDraft(advice.reply); setAdvice(null); }}>{t.brainUse}</button>}
          <button type="button" className="rounded-lg px-3 py-1.5 text-xs" onClick={() => setAdvice(null)}>{t.brainClose}</button>
        </div>
      </div>}

      <AsisteDemo lang={lang} state={state} contactId={selected} messages={all} canUse={!thread.transferred} onUse={setDraft} />

      {!thread.transferred && <>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-500">{t.quickReplies}:</span>
          <button type="button" className={chip} onClick={() => setDraft(priceReply)}>{t.quickPrice}</button>
          <button type="button" className={chip} onClick={() => setDraft(t.quickScheduleText)}>{t.quickSchedule}</button>
          <button type="button" className={chip} onClick={() => setDraft(t.quickThanksText)}>{t.quickThanks}</button>
        </div>
        <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); reply("agent", draft); }}>
          <textarea value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t.writeReply} rows={2} className="flex-1 rounded-lg border p-2.5 text-base" maxLength={600} />
          <button className="rounded-lg bg-slate-950 px-4 py-2.5 font-semibold text-white" disabled={!draft.trim()}>{t.sendOwn}</button>
        </form>
      </>}

      <details className="rounded-xl border border-slate-200 p-3 text-sm">
        <summary className="cursor-pointer font-semibold">{t.contactInfo}</summary>
        <p className="mt-2 text-slate-700">{pick(p.note, lang)}</p>
        <h3 className="mt-3 text-xs font-bold uppercase tracking-wide text-slate-500">{t.notes}</h3>
        <ul className="mt-1 grid gap-1">{(state.notes[p.id] ?? []).map((n, i) => <li key={i} className="fx-card rounded-lg bg-amber-50 p-2">{n}</li>)}</ul>
        <div className="mt-2 flex gap-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.notePlaceholder} maxLength={300} className="min-w-0 flex-1 rounded-lg border p-2 text-base" />
          <button type="button" className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white" onClick={saveNote}>{t.addNote}</button>
        </div>
        <h3 className="mt-3 text-xs font-bold uppercase tracking-wide text-slate-500">{t.contactFollowups}</h3>
        {myFollowups.length ? <ul className="mt-1 grid gap-1">{myFollowups.map((f) => <li key={f.id} className={f.done ? "line-through opacity-70" : ""}>
          {pick(f.task, lang)} · {f.done ? t.done : f.dueInHours < 0 ? `${t.overdue} ${t.agoHours(f.dueInHours)}` : `${t.due} ${t.inHours(f.dueInHours)}`}</li>)}</ul>
          : <p className="mt-1 text-slate-500">{t.none}</p>}
        <h3 className="mt-3 text-xs font-bold uppercase tracking-wide text-slate-500">{t.contactCalls}</h3>
        {myCalls.length ? <ul className="mt-1 grid gap-1">{myCalls.map((c) => <li key={c.id}>
          <span className="text-xs text-slate-500">{c.direction === "in" ? t.callIn : t.callOut} · {c.minutes} {t.min} · {c.at}</span><br />{pick(c.summary, lang)}</li>)}</ul>
          : <p className="mt-1 text-slate-500">{t.none}</p>}
      </details>
    </div>
  </section>;
}

function Bubble({ who, text, t, note }: { who: Extra["from"]; text: string; t: T; note?: string }) {
  if (who === "system") return <li className="mx-auto max-w-[90%] rounded-lg bg-slate-200 px-3 py-1.5 text-center text-xs text-slate-700">{text}</li>;
  const mine = who !== "client";
  return <li className={`max-w-[85%] rounded-xl p-3 text-sm ${mine ? "ml-auto bg-blue-600 text-white" : "bg-white"}`}>
    <p className="text-xs font-bold opacity-80">{who === "client" ? t.client : who === "axira" ? "Axira" : t.you}</p>
    <p className="mt-0.5">{text}</p>
    {note && <p className="mt-1 text-xs italic opacity-80">{note}</p>}
  </li>;
}

// Llamada simulada: pantalla completa con controles, transcripción de Axira, notas, resultado,
// seguimiento y etapa. Al colgar, Axira resume y se puede guardar en el historial de la demostración.
function CallScreen({ t, lang, p, setState, log, close }: {
  t: T; lang: Lang; p: DemoProspect; setState: SetSt; log: (l: string) => void; close: () => void;
}) {
  const sim = t.sim;
  const script = useMemo(() => sim.script(p.name.replace(" (demo)", ""), pick(p.business, lang)), [sim, p, lang]);
  const [phase, setPhase] = useState<"dialing" | "live" | "ended">("dialing");
  const [secs, setSecs] = useState(0);
  const [lines, setLines] = useState(0);
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(false);
  const [hold, setHold] = useState(false);
  const [rec, setRec] = useState(false);
  const [pad, setPad] = useState(false);
  const [digits, setDigits] = useState("");
  const [events, setEvents] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [result, setResult] = useState(0);
  const [follow, setFollow] = useState<number>(0);
  const [stage, setStage] = useState<Stage>(p.stage);

  useEffect(() => { const id = window.setTimeout(() => setPhase("live"), 2000); return () => window.clearTimeout(id); }, []);
  useEffect(() => {
    if (phase !== "live" || hold) return;
    const id = window.setInterval(() => {
      setSecs((x) => x + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, hold]);
  useEffect(() => {
    if (phase !== "live" || hold || lines >= script.length) return;
    const id = window.setTimeout(() => setLines((n) => n + 1), lines === 0 ? 600 : 2600);
    return () => window.clearTimeout(id);
  }, [phase, hold, lines, script.length]);

  const time = `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
  const status = phase === "dialing" ? sim.dialing : phase === "ended" ? sim.ended : hold ? sim.onHold : sim.connected;
  const tip = sim.tips[Math.min(sim.tips.length - 1, Math.floor(lines / 2))];
  const summary = sim.autoSummary(p.name, sim.results[result], notes.trim());

  const save = () => {
    const minutes = Math.max(1, Math.ceil(secs / 60));
    setState((st) => ({
      ...st,
      calls: [{ id: `c${Date.now()}`, prospectId: p.id, minutes, direction: "out", at: lang === "en" ? "Now" : "Ahora", summary: { es: summary, en: summary } }, ...st.calls],
      followups: follow ? [...st.followups, { id: `f${Date.now()}`, prospectId: p.id, dueInHours: follow, task: { es: t.followupTask, en: t.followupTask }, done: false }] : st.followups,
      prospects: st.prospects.map((x) => x.id === p.id ? { ...x, stage } : x),
      notes: notes.trim() ? { ...st.notes, [p.id]: [notes.trim(), ...(st.notes[p.id] ?? [])] } : st.notes,
      threads: st.threads.map((th) => th.prospectId === p.id ? { ...th, extra: [...th.extra, { from: "system", text: t.sysCall(minutes) }] } : th),
    }));
    log(sim.saved(p.name));
    close();
  };
  const ctl = (on: boolean) => `grid place-items-center gap-1 rounded-2xl px-2 py-3 text-xs font-semibold ${on ? "bg-white text-slate-950" : "bg-white/10 text-white"}`;

  // data-fx-off: dentro de la llamada no hay efecto 3D de tarjetas (los botones no se mueven al tocarlos).
  return <div role="dialog" aria-modal="true" aria-label={sim.title} data-fx-off=""
    className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/95 p-4 text-white backdrop-blur">
    <div className="mx-auto grid max-w-md gap-4 pb-10">
      <p className="rounded-lg bg-amber-400/15 px-3 py-2 text-center text-xs text-amber-200">{sim.notice}</p>
      <div className="grid justify-items-center gap-1 pt-2 text-center">
        <span className={`grid h-20 w-20 place-items-center rounded-full bg-gradient-to-br from-blue-500 to-fuchsia-500 text-3xl font-bold ${phase === "dialing" ? "animate-pulse" : ""}`}>{p.name[0]}</span>
        <h2 className="mt-2 text-xl font-bold">{p.name}</h2>
        <p className="text-sm text-slate-300">{pick(p.business, lang)} · ***{p.phoneLast4}</p>
        <p className="text-sm font-semibold text-green-300" aria-live="polite">{status}{phase !== "dialing" && ` · ${time}`}{rec && phase === "live" && ` · ● ${sim.recording}`}</p>
      </div>

      {phase !== "ended" ? <>
        <div className="grid grid-cols-3 gap-2">
          <button type="button" className={ctl(muted)} onClick={() => setMuted((v) => !v)}>{muted ? sim.unmute : sim.mute}</button>
          <button type="button" className={ctl(speaker)} onClick={() => setSpeaker((v) => !v)}>{sim.speaker}</button>
          <button type="button" className={ctl(hold)} disabled={phase !== "live"} onClick={() => setHold((v) => !v)}>{hold ? sim.resume : sim.hold}</button>
          <button type="button" className={ctl(rec)} disabled={phase !== "live"} onClick={() => { setRec((v) => !v); if (!rec) setEvents((e) => [sim.recordNotice, ...e]); }}>{rec ? sim.recording : sim.record}</button>
          <button type="button" className={ctl(pad)} onClick={() => setPad((v) => !v)}>{sim.keypad}</button>
          <button type="button" className={ctl(false)} disabled={phase !== "live"} onClick={() => { setEvents((e) => [sim.transferred, ...e]); log(t.log.transferred(p.name)); }}>{sim.transfer}</button>
        </div>
        {pad && <div className="grid gap-2 rounded-2xl bg-white/5 p-3">
          <p className="min-h-6 text-center font-mono text-lg tracking-widest">{digits}</p>
          <div className="grid grid-cols-3 gap-2">{["1","2","3","4","5","6","7","8","9","*","0","#"].map((d) =>
            <button key={d} type="button" className="rounded-xl bg-white/10 py-2 text-lg font-semibold" onClick={() => setDigits((x) => (x + d).slice(-16))}>{d}</button>)}</div>
        </div>}
        <button type="button" onClick={() => { setPhase("ended"); setHold(false); }} className="mx-auto rounded-full bg-red-600 px-8 py-3 font-bold text-white">{sim.hangUp}</button>
        {events.map((e, i) => <p key={i} className="rounded-lg bg-white/10 px-3 py-2 text-xs">{e}</p>)}

        <section className="rounded-2xl bg-white/5 p-3">
          <h3 className="text-xs font-bold uppercase tracking-wide text-blue-300">{sim.transcript}</h3>
          <ul className="mt-2 grid max-h-56 gap-2 overflow-y-auto text-sm">
            {script.slice(0, lines).map(([who, text], i) => <li key={i} className={`max-w-[85%] rounded-xl px-3 py-2 ${who === "you" ? "ml-auto bg-blue-600" : "bg-white/10"}`}>
              <span className="block text-[11px] font-bold opacity-75">{who === "you" ? t.you : t.client}</span>{text}</li>)}
          </ul>
          {phase === "live" && <p className="mt-2 rounded-lg bg-fuchsia-500/15 px-3 py-2 text-xs text-fuchsia-100"><strong>{sim.tip}:</strong> {tip}</p>}
        </section>
      </> : <section className="rounded-2xl bg-white/5 p-3 text-sm">
        <h3 className="text-xs font-bold uppercase tracking-wide text-blue-300">{sim.summary}</h3>
        <p className="mt-1 text-xs text-slate-300">{sim.duration}: {time}</p>
        <p className="mt-2">{summary}</p>
      </section>}

      <section className="grid gap-3 rounded-2xl bg-white/5 p-3 text-sm">
        <label className="grid gap-1"><span className="text-xs font-bold uppercase tracking-wide text-blue-300">{sim.notes}</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={500} placeholder={sim.notesPh}
            className="rounded-lg border border-white/20 bg-slate-900 p-2 text-base text-white" /></label>
        <div><p className="text-xs font-bold uppercase tracking-wide text-blue-300">{sim.result}</p>
          <div className="mt-1 flex flex-wrap gap-2">{sim.results.map((r, i) =>
            <button key={r} type="button" onClick={() => setResult(i)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${result === i ? "bg-blue-500 text-white" : "bg-white/10"}`}>{r}</button>)}</div></div>
        <div><p className="text-xs font-bold uppercase tracking-wide text-blue-300">{sim.followup}</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {[[sim.noFollowup, 0] as [string, number], ...sim.followups].map(([label, h]) =>
              <button key={label} type="button" onClick={() => setFollow(h)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${follow === h ? "bg-blue-500 text-white" : "bg-white/10"}`}>{label}</button>)}</div></div>
        <label className="grid gap-1"><span className="text-xs font-bold uppercase tracking-wide text-blue-300">{sim.stage}</span>
          <select value={stage} onChange={(e) => setStage(e.target.value as Stage)} className="rounded-lg border border-white/20 bg-slate-900 p-2 text-base text-white">
            {STAGES.map((st) => <option key={st} value={st}>{t.stages[st]}</option>)}</select></label>
      </section>

      {phase === "ended" && <div className="flex flex-wrap justify-center gap-2">
        <button type="button" onClick={save} className="rounded-lg bg-blue-600 px-5 py-2.5 font-semibold text-white">{sim.save}</button>
        <button type="button" onClick={close} className="rounded-lg bg-white/10 px-5 py-2.5 font-semibold">{sim.discard}</button>
      </div>}
    </div>
  </div>;
}

function Prospects({ t, lang, state, setState, log, openContact }: { t: T; lang: Lang; state: St; setState: SetSt; log: (l: string) => void; openContact: (id: string) => void }) {
  const move = (p: DemoProspect, dir: -1 | 1) => {
    const next = STAGES[STAGES.indexOf(p.stage) + dir];
    if (!next) return;
    setState((st) => ({ ...st, prospects: st.prospects.map((x) => x.id === p.id ? { ...x, stage: next } : x) }));
    log(t.log.moved(p.name, t.stages[next]));
  };
  return <section className="grid gap-3 lg:grid-cols-5">
    {STAGES.map((stage: Stage) => { const list = state.prospects.filter((p) => p.stage === stage);
      return <div key={stage} className="rounded-2xl bg-white p-3 shadow-sm">
        <h2 className="flex items-center justify-between font-bold">{t.stages[stage]}<span className="rounded-full bg-slate-100 px-2 text-xs">{list.length}</span></h2>
        <ul className="mt-3 grid gap-2">
          {list.map((p) => <li key={p.id} className="fx-card rounded-xl border border-slate-200 p-3 text-sm">
            <button type="button" onClick={() => openContact(p.id)} className="text-left font-semibold text-blue-700 underline-offset-2 hover:underline">{p.name}</button>
            <p className="text-xs text-slate-500">{pick(p.business, lang)} · {t.channels[p.channel]}</p>
            {PROFILE === "ventas" && (() => { const q = leadQuality(state, p.id, lang); return <p className="mt-1"><TierChip t={t} tier={q.tier} score={q.score} /></p>; })()}
            <p className="mt-1 text-xs">{pick(p.note, lang)}</p>
            <p className="mt-1 text-xs text-slate-500">{t.owner}: {p.owner ?? t.unassigned}</p>
            <div className="mt-2 flex flex-wrap gap-1">
              {STAGES.indexOf(stage) > 0 && <button type="button" className="rounded-lg px-2 py-1 text-xs" onClick={() => move(p, -1)}>{t.moveBack}</button>}
              {STAGES.indexOf(stage) < STAGES.length - 1 && <button type="button" className="rounded-lg bg-blue-600 px-2 py-1 text-xs font-semibold text-white" onClick={() => move(p, 1)}>{t.moveNext}</button>}
              <button type="button" className="rounded-lg px-2 py-1 text-xs" onClick={() => openContact(p.id)}>{t.openChat}</button>
              {!p.owner && <button type="button" className="rounded-lg px-2 py-1 text-xs" onClick={() => {
                setState((st) => ({ ...st, prospects: st.prospects.map((x) => x.id === p.id ? { ...x, owner: t.you } : x) })); log(t.log.assigned(p.name));
              }}>{t.assignMe}</button>}
            </div>
          </li>)}
        </ul>
      </div>; })}
  </section>;
}

function Followups({ t, lang, state, setState, prospect, log, openContact }: {
  t: T; lang: Lang; state: St; setState: SetSt; prospect: (id: string) => DemoProspect; log: (l: string) => void; openContact: (id: string) => void;
}) {
  const update = (f: DemoFollowup, patch: Partial<DemoFollowup>) =>
    setState((st) => ({ ...st, followups: st.followups.map((x) => x.id === f.id ? { ...x, ...patch } : x) }));
  const sorted = [...state.followups].sort((a, b) => Number(a.done) - Number(b.done) || a.dueInHours - b.dueInHours);
  return <section className="rounded-2xl bg-white p-4 shadow-sm">
    <h2 className="font-bold">{t.sections.seguimientos} · {state.followups.filter((f) => !f.done).length} {t.pendingFollowups} · {state.followups.filter((f) => !f.done && f.dueInHours < 0).length} {t.overdueCount}</h2>
    <ul className="mt-3 grid gap-2">
      {sorted.map((f) => { const p = prospect(f.prospectId); const late = !f.done && f.dueInHours < 0;
        return <li key={f.id} className={`fx-card rounded-xl border p-3 text-sm ${late ? "border-red-200 bg-red-50" : "border-slate-200"}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className={f.done ? "line-through opacity-70" : "font-semibold"}>{pick(f.task, lang)}</p>
            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${f.done ? "bg-green-100 text-green-950" : late ? "bg-red-100 text-red-900" : "bg-slate-100"}`}>
              {f.done ? t.done : late ? `${t.overdue} · ${t.agoHours(f.dueInHours)}` : `${t.due} ${t.inHours(f.dueInHours)}`}</span>
          </div>
          <p className="mt-1 text-xs text-slate-500"><button type="button" onClick={() => openContact(p.id)} className="font-semibold text-blue-700">{p.name}</button> · {pick(p.business, lang)}</p>
          {!f.done && <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white" onClick={() => { update(f, { done: true }); log(t.log.done(pick(f.task, lang))); }}>{t.markDone}</button>
            <button type="button" className="rounded-lg px-3 py-1.5 text-xs" onClick={() => { update(f, { dueInHours: Math.max(f.dueInHours, 0) + 24 }); log(t.log.postponed(pick(f.task, lang))); }}>{t.postpone}</button>
          </div>}
        </li>; })}
    </ul>
  </section>;
}

function Calls({ t, lang, state, prospect, openContact, startCall }: {
  t: T; lang: Lang; state: St; prospect: (id: string) => DemoProspect; openContact: (id: string) => void; startCall: (id: string) => void;
}) {
  const used = state.calls.reduce((n, c) => n + c.minutes, 0);
  const [who, setWho] = useState(state.prospects[0]?.id ?? "");
  return <section className="grid gap-4">
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <p className="text-sm text-slate-600">{t.minutesUsed}</p>
      <p className="text-3xl font-bold text-blue-700">{used} <span className="text-base font-normal text-slate-600">{t.ofPlan}</span></p>
      <div className="mt-2 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-blue-600" style={{ width: `${Math.min(100, (used / 200) * 100)}%` }} /></div>
      <p className="mt-2 text-xs text-slate-500">{t.callNote}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="demo-call-who">{t.sim.pick}</label>
        <select id="demo-call-who" value={who} onChange={(e) => setWho(e.target.value)} className="min-w-0 flex-1 rounded-lg border p-2.5 text-base">
          {state.prospects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button type="button" onClick={() => who && startCall(who)} className="rounded-lg bg-green-600 px-4 py-2.5 font-semibold text-white">{t.sim.newCall}</button>
      </div>
    </div>
    <ul className="grid gap-2">
      {state.calls.map((c) => { const p = prospect(c.prospectId);
        return <li key={c.id} className="fx-card rounded-2xl bg-white p-4 text-sm shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2"><button type="button" onClick={() => openContact(p.id)} className="font-bold text-blue-700">{p.name}</button>
            <span className="text-xs text-slate-500">{c.direction === "in" ? t.callIn : t.callOut} · {c.minutes} {t.min} · {c.at}</span></div>
          <p className="mt-1"><span className="text-xs font-bold text-blue-700">Axira · </span>{pick(c.summary, lang)}</p>
          <button type="button" onClick={() => startCall(p.id)} className="mt-2 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white">{t.sim.callAgain}</button>
        </li>; })}
    </ul>
  </section>;
}

function Campaigns({ t, state, setState, log }: { t: T; state: St; setState: SetSt; log: (l: string) => void }) {
  const [name, setName] = useState(t.defaultCampaign);
  const [msg, setMsg] = useState(t.defaultCampaignMsg);
  const [segment, setSegment] = useState<"all" | Stage>("all");
  const [saved, setSaved] = useState(false);
  const pool = state.prospects.filter((p) => p.stage !== "perdido" && (segment === "all" || p.stage === segment));
  const recipients = pool.filter((p) => p.consent);
  const excluded = pool.length - recipients.length;
  return <section className="grid gap-4 lg:grid-cols-2">
    <form className="grid gap-3 rounded-2xl bg-white p-4 shadow-sm" onSubmit={(e) => {
      e.preventDefault();
      setState((st) => ({ ...st, campaigns: [...st.campaigns, { name, recipients: recipients.length }] }));
      log(t.log.campaign(name, recipients.length)); setSaved(true);
    }}>
      <label className="grid gap-1 text-sm">{t.campaignName}<input value={name} onChange={(e) => { setName(e.target.value); setSaved(false); }} maxLength={80} className="rounded-lg border p-2.5" required /></label>
      <label className="grid gap-1 text-sm">{t.campaignMsg}<textarea value={msg} onChange={(e) => { setMsg(e.target.value); setSaved(false); }} maxLength={500} rows={4} className="rounded-lg border p-2.5" required /></label>
      <label className="grid gap-1 text-sm">{t.segment}
        <select value={segment} onChange={(e) => { setSegment(e.target.value as "all" | Stage); setSaved(false); }} className="rounded-lg border p-2.5">
          <option value="all">{t.segmentAll}</option>
          {STAGES.filter((s) => s !== "perdido").map((s) => <option key={s} value={s}>{t.segmentStage}: {t.stages[s]}</option>)}
        </select></label>
      <p className="text-sm"><strong>{recipients.length}</strong> {t.recipients}{excluded > 0 && <> · <strong>{excluded}</strong> {t.excludedOptOut}</>}</p>
      <button className="w-fit rounded-lg bg-blue-600 px-4 py-2.5 font-semibold text-white" disabled={recipients.length === 0}>{t.schedule}</button>
      {saved && <p role="status" className="rounded-lg bg-green-100 p-3 text-sm text-green-950">{t.scheduled}</p>}
      <p className="text-xs text-slate-500">{t.campaignNote}</p>
    </form>
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <ul className="grid gap-2 text-sm">
        {recipients.slice(0, 4).map((p) => <li key={p.id} className="fx-card rounded-xl bg-slate-100 p-3">
          <p className="text-xs font-bold">{p.name}</p><p className="mt-1">{msg.replaceAll("{nombre}", p.name.split(" ")[0])}</p></li>)}
      </ul>
    </div>
  </section>;
}

function Dashboard({ t, state, unread, overdue }: { t: T; state: St; unread: number; overdue: number }) {
  const active = state.prospects.filter((p) => p.stage !== "perdido");
  const clients = state.prospects.filter((p) => p.stage === "cliente");
  const conversion = state.prospects.length ? Math.round((clients.length / state.prospects.length) * 100) : 0;
  const monthly = clients.reduce((n, p) => n + p.value, 0);
  const max = Math.max(1, ...STAGES.map((s) => state.prospects.filter((p) => p.stage === s).length));
  return <section className="grid gap-4">
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
      {([[t.kpiProspects, active.length], [t.kpiClients, clients.length], [t.kpiConversion, `${conversion}%`],
        [t.kpiMonthly, `$${monthly.toFixed(2)}`], [t.kpiOverdue, overdue], [t.kpiUnread, unread]] as const).map(([label, value]) =>
        <div key={label} className="fx-card rounded-xl bg-white p-4 shadow-sm"><p className="text-xs text-slate-600">{label}</p><p className="mt-1 text-2xl font-bold">{value}</p></div>)}
    </div>
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <h2 className="font-bold">{t.byStage}</h2>
      <ul className="mt-3 grid gap-2 text-sm">
        {STAGES.map((s) => { const n = state.prospects.filter((p) => p.stage === s).length;
          return <li key={s} className="grid grid-cols-[8rem_1fr_2rem] items-center gap-2"><span>{t.stages[s]}</span>
            <span className="h-3 rounded-full bg-slate-100"><span className="block h-3 rounded-full bg-blue-600" style={{ width: `${(n / max) * 100}%` }} /></span><span className="text-right">{n}</span></li>; })}
      </ul>
    </div>
  </section>;
}

function Activity({ t, state }: { t: T; state: St }) {
  return <section className="rounded-2xl bg-white p-4 shadow-sm">
    <h2 className="font-bold">{t.sections.actividad}</h2>
    {state.log.length === 0 ? <p className="mt-2 text-sm text-slate-600">{t.activityEmpty}</p>
      : <ol className="mt-3 grid gap-2 text-sm">{state.log.map((l, i) => <li key={i} className="fx-card rounded-lg border border-slate-200 p-2">{l}</li>)}</ol>}
  </section>;
}

// Brain en la demostración: mismas respuestas que el Brain real, con un límite de 5 preguntas solo en esta pantalla.
const DEMO_BRAIN_LIMIT = 5;
function BrainDemo({ t, lang, catalog, state, overdue, log }: { t: T; lang: Lang; catalog: Catalog; state: St; overdue: number; log: (l: string) => void }) {
  const [messages, setMessages] = useState<Array<{ role: "user" | "brain"; text: string; free?: boolean }>>([]);
  const [used, setUsed] = useState(0);
  const [extra, setExtra] = useState(0);
  const [draft, setDraft] = useState("");
  const allowance = useMemo(() => brainAllowance(catalog, {}), [catalog]);
  const limit = DEMO_BRAIN_LIMIT + extra;
  const count = (s: Stage) => state.prospects.filter((p) => p.stage === s).length;
  const crm = {
    offers: { active: [lang === "en" ? "Autopilot promo (demo)" : "Promoción Autopilot (demo)"], drafts: [], expiring: [] },
    prospects: { total: state.prospects.length, new_count: count("nuevo"), interested_count: count("interesado"), followup_count: count("seguimiento"),
      overdue_count: overdue, due_next_7_days: state.followups.filter((f) => !f.done && f.dueInHours >= 0).length },
  };
  const ask = (q: string) => {
    const text = q.trim();
    if (text.length < 2 || used >= limit) return;
    const demoAllowance = { ...allowance, plan: { key: "demo", name: lang === "en" ? "Demo" : "Demostración", questions: DEMO_BRAIN_LIMIT }, limit, packs: extra ? 1 : 0 };
    const r = answerBrain({ message: text, language: lang, catalog, crm, allowance: demoAllowance, used: used + 1 });
    if (r.charge) setUsed((u) => u + 1);
    setMessages((m) => [...m, { role: "user", text }, { role: "brain", text: r.text, free: !r.charge }]);
    setDraft("");
  };
  const b = t.brain;
  return <section className="grid gap-4">
    <div className="rounded-2xl bg-white p-4 shadow-sm sm:p-6">
      <div className="flex items-center gap-3">
        <img src="/axiomos-brain-icon.webp" alt="" width={48} height={48} className="h-12 w-12 rounded-full bg-slate-950 p-1" />
        <p className="text-sm text-slate-700">{b.intro}</p>
      </div>
      <p className="mt-3 text-sm font-semibold" aria-live="polite">{b.meter(Math.max(0, limit - used), limit)}</p>
      <div className="mt-3 grid max-h-[50vh] gap-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3">
        {messages.length === 0 && <div className="flex flex-wrap gap-2">{b.suggestions.map((s) => <button key={s} type="button" onClick={() => ask(s)}
          className="rounded-full border border-blue-200 bg-white px-3 py-1.5 text-left text-sm font-medium text-blue-800">{s}</button>)}</div>}
        {messages.map((m, i) => <p key={i} className={`max-w-[85%] whitespace-pre-line rounded-2xl px-3 py-2 text-sm ${m.role === "user" ? "justify-self-end bg-blue-600 text-white" : "border border-slate-200 bg-white"}`}>
          {m.text}{m.free && <span className="mt-1 block text-xs font-semibold text-slate-500">{b.free}</span>}</p>)}
      </div>
      {used >= limit ? <div role="alert" className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
        <p className="text-sm">{b.blocked}</p>
        {allowance.pack && <p className="mt-1 text-sm font-semibold">{b.pack(allowance.pack.questions.toLocaleString(lang === "en" ? "en-US" : "es-PR"), money(allowance.pack.price_cents))}</p>}
        <button type="button" className="mt-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
          onClick={() => { setExtra((e) => e + (allowance.pack?.questions ?? 5)); log(b.packAdded); }}>{b.addPack}</button>
      </div> : <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(draft); }}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={600} placeholder={b.placeholder} aria-label={b.placeholder}
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-base" />
        <button type="submit" disabled={draft.trim().length < 2} className="shrink-0 rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white disabled:opacity-50">{b.send}</button>
      </form>}
    </div>
  </section>;
}


function Agenda({ t, lang, state, setState, prospect, log, openContact }: {
  t: T; lang: Lang; state: St; setState: SetSt; prospect: (id: string) => DemoProspect; log: (l: string) => void; openContact: (id: string) => void;
}) {
  const a = t.agenda;
  const [who, setWho] = useState(state.prospects[0]?.id ?? "");
  const [day, setDay] = useState(1);
  const [time, setTime] = useState("10:00");
  const [kind, setKind] = useState<Appointment["kind"]>("demo");
  const sorted = [...state.appointments].sort((x, y) => x.dayOffset - y.dayOffset || (timeToMinutes(x.time) ?? 0) - (timeToMinutes(y.time) ?? 0));
  const dow = prNow().dow;
  const label = (d: number) => { const l = dayLabel(d, dow, lang).replace(/^el /, ""); return l.charAt(0).toUpperCase() + l.slice(1); };
  const [moving, setMoving] = useState<string | null>(null);
  const [moveDay, setMoveDay] = useState(0);
  const [moveTime, setMoveTime] = useState("10:00");
  const to24 = (shown: string) => { const m = timeToMinutes(shown) ?? 600; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
  const startMove = (id: string) => { const ap = state.appointments.find((x) => x.id === id)!; setMoving(id); setMoveDay(ap.dayOffset); setMoveTime(to24(ap.time)); };
  const saveMove = () => {
    const ap = state.appointments.find((x) => x.id === moving); if (!ap) return;
    const [h, m] = moveTime.split(":").map(Number);
    const time = minutesToTime(h * 60 + m);
    setState((st) => ({ ...st, appointments: st.appointments.map((x) => x.id === ap.id ? { ...x, dayOffset: moveDay, time, confirmed: false } : x) }));
    log(lang === "en" ? `${prospect(ap.prospectId).name}'s appointment moved to ${label(moveDay)} ${time} (demo).` : `Cita de ${prospect(ap.prospectId).name} movida a ${label(moveDay).toLowerCase()} ${time} (demostración).`);
    setMoving(null);
  };
  const remove = (id: string) => {
    const ap = state.appointments.find((x) => x.id === id)!;
    setState((st) => ({ ...st, appointments: st.appointments.filter((x) => x.id !== id) }));
    log(lang === "en" ? `${prospect(ap.prospectId).name}'s appointment cancelled (demo).` : `Cita de ${prospect(ap.prospectId).name} cancelada (demostración).`);
  };
  const add = () => {
    if (!who) return;
    const p = prospect(who);
    const [h, m] = time.split(":").map(Number);
    const shown = `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
    setState((st) => ({ ...st, appointments: [...st.appointments, { id: `a${Date.now()}`, prospectId: who, dayOffset: day, time: shown, kind,
      place: { es: p.business.es.split("·").at(-1)?.trim() ?? "", en: p.business.en.split("·").at(-1)?.trim() ?? "" }, note: { es: a.kinds[kind], en: a.kinds[kind] }, confirmed: false }] }));
    log(a.added(p.name));
  };
  const confirm = (id: string) => {
    const ap = state.appointments.find((x) => x.id === id)!;
    setState((st) => ({ ...st, appointments: st.appointments.map((x) => x.id === id ? { ...x, confirmed: true } : x) }));
    log(a.confirmedLog(prospect(ap.prospectId).name));
  };
  const days = Array.from({ length: 14 }, (_, i) => i);
  return <section className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <h2 className="font-bold">{a.title}</h2>
      <p className="mt-1 text-sm text-slate-600">{a.reminder}</p>
      <div className="mt-3 grid gap-3">
        {days.filter((d) => sorted.some((x) => x.dayOffset === d)).map((d) => <div key={d}>
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">{label(d)}</h3>
          <ul className="mt-1 grid gap-2">
            {sorted.filter((x) => x.dayOffset === d).map((x) => { const p = prospect(x.prospectId);
              return <li key={x.id} className="fx-card flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-sm">
                <span><strong>{x.time}</strong> · {a.kinds[x.kind]} · <button type="button" className="font-semibold text-blue-700" onClick={() => openContact(p.id)}>{p.name}</button>
                  <br /><span className="text-slate-600">{pick(x.place, lang)} · {pick(x.note, lang)}</span></span>
                <span className="flex flex-wrap items-center gap-2">
                  {x.confirmed ? <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-bold text-green-950">{a.confirmed}</span>
                    : <button type="button" className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white" onClick={() => confirm(x.id)}>{a.confirm}</button>}
                  <button type="button" className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold" onClick={() => startMove(x.id)}>{lang === "en" ? "Move" : "Mover"}</button>
                  <button type="button" className="rounded-lg px-2 py-1.5 text-xs text-red-700" onClick={() => remove(x.id)}>{lang === "en" ? "Cancel" : "Cancelar"}</button>
                </span>
                {moving === x.id && <span className="flex w-full flex-wrap items-center gap-2 rounded-lg bg-blue-50 p-2">
                  <select value={moveDay} onChange={(e) => setMoveDay(Number(e.target.value))} className="rounded-lg border p-1.5 text-base">
                    {days.map((d) => <option key={d} value={d}>{label(d)}</option>)}</select>
                  <input type="time" value={moveTime} onChange={(e) => setMoveTime(e.target.value)} className="rounded-lg border p-1.5 text-base" />
                  <button type="button" className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white" onClick={saveMove}>{lang === "en" ? "Save" : "Guardar"}</button>
                  <button type="button" className="rounded-lg px-2 py-1.5 text-xs" onClick={() => setMoving(null)}>{lang === "en" ? "Back" : "Volver"}</button>
                </span>}
              </li>; })}
          </ul>
        </div>)}
      </div>
    </div>
    <form className="grid content-start gap-2 rounded-2xl bg-white p-4 text-sm shadow-sm" onSubmit={(e) => { e.preventDefault(); add(); }}>
      <h2 className="font-bold">{a.newTitle}</h2>
      <label className="grid gap-1">{a.who}
        <select value={who} onChange={(e) => setWho(e.target.value)} className="rounded-lg border p-2 text-base">
          {state.prospects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className="grid gap-1">{a.when}
        <select value={day} onChange={(e) => setDay(Number(e.target.value))} className="rounded-lg border p-2 text-base">
          {days.map((d) => <option key={d} value={d}>{label(d)}</option>)}</select></label>
      <label className="grid gap-1">{a.time}
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="rounded-lg border p-2 text-base" /></label>
      <label className="grid gap-1">{a.kind}
        <select value={kind} onChange={(e) => setKind(e.target.value as Appointment["kind"])} className="rounded-lg border p-2 text-base">
          {(["demo", "instalacion", "filtro", "seguimiento"] as const).map((k) => <option key={k} value={k}>{a.kinds[k]}</option>)}</select></label>
      <button className="mt-1 rounded-lg bg-blue-600 px-4 py-2.5 font-semibold text-white">{a.add}</button>
    </form>
  </section>;
}

function Inventory({ t, lang, state, setState, log, openContact }: {
  t: T; lang: Lang; state: St; setState: SetSt; log: (l: string) => void; openContact: (id: string) => void;
}) {
  const inv = t.inventory;
  const low = state.inventory.filter((i) => i.stock < i.min);
  const change = (id: string, delta: number) => {
    const item = state.inventory.find((i) => i.id === id)!;
    if (delta < 0 && item.stock <= 0) return;
    setState((st) => ({ ...st, inventory: st.inventory.map((i) => i.id === id ? { ...i, stock: i.stock + delta } : i) }));
    log(delta < 0 ? inv.sold(pick(item.name, lang)) : inv.received(pick(item.name, lang)));
  };
  // Clientes con purificador: Axira les recuerda el filtro.
  const refill = state.prospects.filter((p) => p.stage === "cliente");
  return <section className="grid gap-4">
    {low.length > 0 && <p role="status" className="rounded-xl bg-amber-100 p-3 text-sm font-semibold text-amber-950">{inv.lowAlert(low.length)}</p>}
    <div className="overflow-x-auto rounded-2xl bg-white p-4 shadow-sm">
      <h2 className="font-bold">{inv.title}</h2>
      <table className="mt-3 w-full min-w-[560px] text-left text-sm">
        <thead><tr className="text-xs uppercase tracking-wide text-slate-500">
          <th className="py-2">{inv.product}</th><th>{inv.category}</th><th>{inv.stock}</th><th>{inv.min}</th><th>{inv.price}</th><th></th></tr></thead>
        <tbody>{state.inventory.map((i) => <tr key={i.id} className="border-t border-slate-100">
          <td className="py-2 font-semibold">{pick(i.name, lang)}</td>
          <td>{pick(i.category, lang)}</td>
          <td><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${i.stock < i.min ? "bg-amber-100 text-amber-900" : "bg-green-100 text-green-950"}`}>{i.stock} {pick(i.unit, lang)} · {i.stock < i.min ? inv.low : inv.ok}</span></td>
          <td>{i.min}</td>
          <td>{i.price === null ? inv.quote : money(i.price * 100)}</td>
          <td className="whitespace-nowrap"><button type="button" className="rounded-lg px-2 py-1 text-xs" onClick={() => change(i.id, -1)}>{inv.sell}</button>
            <button type="button" className="rounded-lg px-2 py-1 text-xs" onClick={() => change(i.id, 1)}>{inv.restock}</button></td>
        </tr>)}</tbody>
      </table>
      <p className="mt-3 text-xs text-slate-500">{inv.note}</p>
    </div>
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <h2 className="font-bold">{inv.refillTitle}</h2>
      <p className="mt-1 text-sm text-slate-600">{inv.refillText}</p>
      {refill.length ? <ul className="mt-2 grid gap-2">{refill.map((p) => <li key={p.id}>
        <button type="button" className="fx-card w-full rounded-xl border border-slate-200 p-3 text-left text-sm" onClick={() => openContact(p.id)}>
          <strong>{p.name}</strong> · {pick(p.business, lang)}<br /><span className="text-slate-600">{pick(p.note, lang)}</span></button></li>)}</ul>
        : <p className="mt-2 text-sm text-slate-500">{inv.refillNone}</p>}
    </div>
  </section>;
}

// ===== Filtro de prospectos (perfil ventas) =====
type LeadTier = typeof LEAD_TIERS[number];
type Quality = ReturnType<typeof scoreLead>;

function leadQuality(state: St, id: string, lang: Lang): Quality {
  const th = state.threads.find((x) => x.prospectId === id);
  const messages = [
    ...(th?.messages ?? []).map((m) => ({ from: m.from as "client" | "axira" | "agent", text: pick(m.text, lang) })),
    ...(th?.extra ?? []).filter((e) => e.from !== "system").map((e) => ({ from: e.from as "client" | "axira" | "agent", text: e.text })),
  ];
  const answeredNow = (th?.extra ?? []).some((e) => e.from === "client");
  return scoreLead({
    messages,
    source: VENTAS_SOURCES[id] ?? "desconocido",
    hoursSinceLastClient: answeredNow ? 0 : (VENTAS_SILENCE_HOURS[id] ?? null),
    hasAppointment: state.appointments.some((a) => a.prospectId === id && a.confirmed),
    manualTier: state.manualTiers[id] ?? null,
  });
}

const TIER_STYLE: Record<LeadTier, string> = {
  listo: "bg-green-100 text-green-950 border-green-300",
  tibio: "bg-amber-100 text-amber-950 border-amber-300",
  curioso: "bg-slate-200 text-slate-800 border-slate-300",
  descartado: "bg-red-100 text-red-900 border-red-300",
};
const TIER_DOT: Record<LeadTier, string> = { listo: "🟢", tibio: "🟡", curioso: "⚪", descartado: "🔴" };

function TierChip({ t, tier, score }: { t: T; tier: LeadTier; score?: number }) {
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold ${TIER_STYLE[tier]}`}>
    {TIER_DOT[tier]} {t.quality.tiers[tier]}{typeof score === "number" ? ` · ${score}` : ""}
  </span>;
}

function LeadFilter({ t, lang, state, setState, log, openContact }: {
  t: T; lang: Lang; state: St; setState: SetSt; log: (l: string) => void; openContact: (id: string) => void;
}) {
  const q = t.quality;
  const [filter, setFilter] = useState<"all" | LeadTier>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [trial, setTrial] = useState("");
  const [trialResult, setTrialResult] = useState<Quality | null>(null);
  const rows = state.prospects.filter((p) => p.stage !== "cliente").map((p) => ({ p, qa: leadQuality(state, p.id, lang) }))
    .sort((a, b) => LEAD_TIERS.indexOf(a.qa.tier) - LEAD_TIERS.indexOf(b.qa.tier) || b.qa.score - a.qa.score);
  const sum = summarizeLeads(rows.map((r) => r.qa));
  const ads = rows.filter((r) => VENTAS_SOURCES[r.p.id] === "meta_ad");
  const adsGood = ads.filter((r) => r.qa.tier === "listo" || r.qa.tier === "tibio").length;
  const shown = filter === "all" ? rows : rows.filter((r) => r.qa.tier === filter);

  const simulate = (id: string) => {
    const th = state.threads.find((x) => x.prospectId === id);
    const next = th ? DATA.replies[id]?.[th.replies] : undefined;
    if (!th || !next) return;
    setState((st) => ({ ...st, threads: st.threads.map((x) => x.prospectId === id
      ? { ...x, replies: x.replies + 1, extra: [...x.extra, { from: "client", text: pick(next, lang) }] } : x) }));
  };
  const setManual = (id: string, name: string, tier: LeadTier | "auto") => {
    setState((st) => {
      const manualTiers = { ...st.manualTiers };
      if (tier === "auto") delete manualTiers[id]; else manualTiers[id] = tier;
      return { ...st, manualTiers };
    });
    log(q.changed(name, tier === "auto" ? q.auto : q.tiers[tier]));
  };

  return <section className="grid gap-4">
    <div className="rounded-2xl bg-white p-5 shadow-sm">
      <h2 className="text-xl font-bold">{q.title}</h2>
      <p className="mt-1 text-sm text-slate-600">{q.intro}</p>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {LEAD_TIERS.map((tier) => <button key={tier} type="button" onClick={() => setFilter(filter === tier ? "all" : tier)}
          aria-pressed={filter === tier}
          className={`fx-card rounded-xl border p-3 text-left ${TIER_STYLE[tier]} ${filter === tier ? "ring-2 ring-blue-500" : ""}`}>
          <p className="text-2xl font-bold">{sum[tier]}</p>
          <p className="text-xs font-bold">{TIER_DOT[tier]} {q.tiers[tier]}</p>
          <p className="text-xs">{q.tierHelp[tier]}</p>
        </button>)}
      </div>
      {ads.length > 0 && <p className="mt-3 rounded-lg bg-blue-50 p-3 text-sm text-blue-900"><strong>{q.adsTitle}:</strong> {q.adsText(adsGood, ads.length)}</p>}
      {filter !== "all" && <button type="button" className="mt-3 rounded-lg px-3 py-1.5 text-sm" onClick={() => setFilter("all")}>{q.all}</button>}
    </div>

    <ul className="grid gap-3">
      {shown.map(({ p, qa }) => {
        const ask = nextQualifyingQuestion(qa);
        const th = state.threads.find((x) => x.prospectId === p.id);
        const canSimulate = !!(th && DATA.replies[p.id]?.[th.replies]);
        const lastClient = [...(th?.messages ?? []).filter((m) => m.from === "client").map((m) => pick(m.text, lang)),
          ...(th?.extra ?? []).filter((e) => e.from === "client").map((e) => e.text)].at(-1);
        const silence = (th?.extra ?? []).some((e) => e.from === "client") ? null : VENTAS_SILENCE_HOURS[p.id];
        return <li key={p.id} className="fx-card rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <button type="button" onClick={() => openContact(p.id)} className="text-left font-semibold text-blue-700 underline-offset-2 hover:underline">{p.name}</button>
              <p className="text-xs text-slate-500">{q.sources[VENTAS_SOURCES[p.id] ?? "desconocido"]} · {t.channels[p.channel]}{typeof silence === "number" ? ` · ${q.silence(silence)}` : ""}</p>
            </div>
            <div className="flex items-center gap-2">
              <TierChip t={t} tier={qa.tier} score={qa.score} />
              {qa.manual && <span className="text-xs text-slate-500">({q.manual})</span>}
            </div>
          </div>
          <div className="mt-2 h-2 w-full rounded-full bg-slate-100" aria-hidden="true">
            <div className={`h-2 rounded-full ${qa.tier === "listo" ? "bg-green-500" : qa.tier === "tibio" ? "bg-amber-400" : qa.tier === "descartado" ? "bg-red-400" : "bg-slate-400"}`} style={{ width: `${qa.score}%` }} />
          </div>
          {lastClient && <p className="mt-2 text-sm italic text-slate-700">“{lastClient}”</p>}
          <p className="mt-2 text-sm"><strong>{q.next}:</strong> {pick(qa.next, lang)}</p>
          {ask && <p className="mt-1 text-sm text-blue-800"><strong>{q.ask}:</strong> {pick(ask, lang)}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="rounded-lg px-3 py-1.5 text-xs" onClick={() => setOpen(open === p.id ? null : p.id)}>{q.why} ({qa.reasons.length})</button>
            {canSimulate && <button type="button" className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white" onClick={() => simulate(p.id)}>{q.simulate}</button>}
            <button type="button" className="rounded-lg px-3 py-1.5 text-xs" onClick={() => openContact(p.id)}>{t.openChat}</button>
            <label className="flex items-center gap-1 text-xs">{q.change}:
              <select className="rounded-lg border border-slate-300 px-2 py-1 text-xs" value={state.manualTiers[p.id] ?? "auto"}
                onChange={(e) => setManual(p.id, p.name, e.target.value as LeadTier | "auto")}>
                <option value="auto">{q.auto}</option>
                {LEAD_TIERS.map((tier) => <option key={tier} value={tier}>{q.tiers[tier]}</option>)}
              </select>
            </label>
          </div>
          {open === p.id && <ul className="mt-3 grid gap-1 text-sm">
            {qa.reasons.map((r) => <li key={r.key} className="flex justify-between gap-3 rounded-lg bg-slate-50 px-3 py-1.5">
              <span>{lang === "en" ? r.en : r.es}</span>
              <span className={`font-bold ${r.points > 0 ? "text-green-700" : r.points < 0 ? "text-red-700" : "text-slate-500"}`}>{r.points > 0 ? `+${r.points}` : r.points === 0 ? "—" : r.points}</span>
            </li>)}
          </ul>}
        </li>;
      })}
    </ul>

    <div className="rounded-2xl bg-white p-5 shadow-sm">
      <h3 className="font-bold">{q.tryTitle}</h3>
      <p className="mt-1 text-sm text-slate-600">{q.tryHelp}</p>
      <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (trial.trim()) setTrialResult(scoreLead({ messages: [{ from: "client", text: trial }], source: "meta_ad" })); }}>
        <input value={trial} onChange={(e) => setTrial(e.target.value)} placeholder={q.tryPlaceholder} aria-label={q.tryTitle}
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" maxLength={400} />
        <button type="submit" disabled={!trial.trim()} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{q.tryButton}</button>
      </form>
      {trialResult && <div className="mt-3 grid gap-2 text-sm">
        <p><TierChip t={t} tier={trialResult.tier} score={trialResult.score} /></p>
        <ul className="grid gap-1">{trialResult.reasons.map((r) => <li key={r.key} className="flex justify-between gap-3 rounded-lg bg-slate-50 px-3 py-1.5">
          <span>{lang === "en" ? r.en : r.es}</span><span className="font-bold">{r.points > 0 ? `+${r.points}` : r.points === 0 ? "—" : r.points}</span></li>)}</ul>
        <p><strong>{q.next}:</strong> {pick(trialResult.next, lang)}</p>
      </div>}
      <p className="mt-3 text-xs text-slate-500">{q.note}</p>
    </div>
  </section>;
}

// ===== Consumo del mes (perfil ventas) =====
const money2 = (cents: number) => `$${(cents / 100).toFixed(2)}`;

function UsagePanel({ t, state, setState, log }: { t: T; state: St; setState: SetSt; log: (l: string) => void }) {
  const u = t.usage;
  const resp = meterStatus(state.usage.axira_responses, BASIC_LIMITS.axira_responses);
  const paused = state.overageMode === "pausar" && resp.used >= resp.included;
  const addReplies = (n: number) => setState((st) => {
    const before = st.usage.axira_responses;
    const cap = st.overageMode === "pausar" ? Math.max(before, BASIC_LIMITS.axira_responses) : Infinity;
    const after = Math.min(before + n, cap);
    const crossed = alertsCrossed(before, after, BASIC_LIMITS.axira_responses);
    const msgs = crossed.map((lvl) => u.alert(lvl, after, BASIC_LIMITS.axira_responses));
    return { ...st, usage: { ...st.usage, axira_responses: after, meta_service_messages: st.usage.meta_service_messages + (after - before) },
      usageAlerts: [...msgs, ...st.usageAlerts], log: [...msgs, ...st.log].slice(0, 40) };
  });
  const invoice = (planCents: number) => estimateInvoice({ planCents, usage: state.usage });
  const levelStyle: Record<string, string> = { ok: "bg-green-100 text-green-950", aviso: "bg-amber-100 text-amber-950", limite: "bg-orange-100 text-orange-950", exceso: "bg-red-100 text-red-900" };
  const barStyle: Record<string, string> = { ok: "bg-green-500", aviso: "bg-amber-400", limite: "bg-orange-500", exceso: "bg-red-500" };

  return <section className="grid gap-4">
    <div className="rounded-2xl bg-white p-5 shadow-sm">
      <h2 className="text-xl font-bold">{u.title}</h2>
      <p className="mt-1 text-sm text-slate-600">{u.intro}</p>
      <ul className="mt-4 grid gap-3">
        {METERS.map((m) => { const s = meterStatus(state.usage[m] ?? 0, BASIC_LIMITS[m]);
          return <li key={m} className="fx-card rounded-xl border border-slate-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-semibold">{u.meters[m]}</span>
              <span className="flex items-center gap-2"><span>{u.of(s.used, s.included)}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${levelStyle[s.level]}`}>{u.levels[s.level]}</span></span>
            </div>
            <div className="mt-2 h-2 w-full rounded-full bg-slate-100" aria-hidden="true">
              <div className={`h-2 rounded-full ${barStyle[s.level]}`} style={{ width: `${Math.min(100, s.pct)}%` }} />
            </div>
          </li>; })}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={paused} onClick={() => addReplies(1)}>{u.add1}</button>
        <button type="button" className="rounded-lg px-3 py-2 text-sm disabled:opacity-50" disabled={paused} onClick={() => addReplies(50)}>{u.add50}</button>
      </div>
      {paused && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">{u.paused}</p>}
    </div>

    <div className="rounded-2xl bg-white p-5 shadow-sm">
      <h3 className="font-bold">{u.modeTitle}</h3>
      <div className="mt-2 grid gap-2 text-sm">
        {([["seguir", u.modeKeep], ["pausar", u.modePause]] as const).map(([k, label]) => <label key={k} className="flex items-center gap-2">
          <input type="radio" name="overage" checked={state.overageMode === k} onChange={() => { setState((st) => ({ ...st, overageMode: k })); log(label); }} />{label}
        </label>)}
      </div>
    </div>

    <div className="rounded-2xl bg-white p-5 shadow-sm">
      <h3 className="font-bold">{u.alertsTitle}</h3>
      {state.usageAlerts.length === 0 ? <p className="mt-2 text-sm text-slate-600">{u.noAlerts}</p>
        : <ul className="mt-2 grid gap-1 text-sm">{state.usageAlerts.map((a, i) => <li key={i} className="rounded-lg bg-amber-50 px-3 py-1.5 text-amber-950">🔔 {a}</li>)}</ul>}
    </div>

    <div className="rounded-2xl bg-white p-5 shadow-sm">
      <h3 className="font-bold">{u.invoiceTitle}</h3>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {([[u.promo, 999], [u.regular, 1795]] as const).map(([title, cents]) => { const inv = invoice(cents);
          return <div key={title} className="fx-card rounded-xl border border-slate-200 p-3 text-sm">
            <p className="font-semibold">{title}</p>
            <ul className="mt-2 grid gap-1">{inv.lines.map((l) => <li key={l.key} className="flex justify-between gap-3">
              <span>{l.label}<span className="block text-xs text-slate-500">{l.detail}</span></span><span className="font-semibold">{l.cents == null ? "—" : money2(l.cents)}</span></li>)}</ul>
            <p className="mt-2 flex justify-between border-t border-slate-200 pt-2 font-bold"><span>{u.subtotal}</span><span>{money2(inv.subtotalCents)}</span></p>
          </div>; })}
      </div>
      <p className="mt-3 text-xs text-slate-500">{u.ivu} {u.metaNote}</p>
      <p className="mt-1 text-xs text-slate-500">{u.note}</p>
    </div>
  </section>;
}

// ---------- "Habla con tu CRM": una barra para pedir las cosas en vez de buscar botones ----------
const CMD_TEXT = {
  es: {
    title: "Habla con tu CRM", hint: "Escribe o dicta lo que necesitas. Si cambia algo, te enseño el plan y tú lo apruebas.",
    placeholder: "Ej.: pasa las citas de mañana al jueves", send: "Pedir", mic: "Dictar", listening: "Te escucho…", noMic: "Este navegador no permite dictar; escríbelo.",
    approve: (n: number) => `Aprobar ${n === 1 ? "1 cambio" : `${n} cambios`}`, cancel: "Cancelar", contacts: "Le escribe al cliente", demoNoSend: "En el demo no se envía nada.",
    done: (n: number) => `Listo: ${n === 1 ? "1 cambio hecho" : `${n} cambios hechos`}.`, cancelled: "Cancelado: no cambié nada.", you: "Tú",
    sysMoved: (when: string) => `Cita movida a ${when}. Axira le avisaría al cliente (demo: no se envió).`, sysConfirm: "Axira le pidió confirmar la cita por WhatsApp (demo: no se envió).",
    sysSent: "Mensaje aprobado por ti (demo: no se envió).", logPrefix: "Habla con tu CRM",
  },
  en: {
    title: "Talk to your CRM", hint: "Type or speak what you need. If it changes something, I show you the plan and you approve it.",
    placeholder: "E.g.: move tomorrow's appointments to Thursday", send: "Ask", mic: "Speak", listening: "Listening…", noMic: "This browser can't take dictation; type it.",
    approve: (n: number) => `Approve ${n === 1 ? "1 change" : `${n} changes`}`, cancel: "Cancel", contacts: "Messages the client", demoNoSend: "Nothing is sent in the demo.",
    done: (n: number) => `Done: ${n === 1 ? "1 change made" : `${n} changes made`}.`, cancelled: "Cancelled: nothing changed.", you: "You",
    sysMoved: (when: string) => `Appointment moved to ${when}. Axira would let the client know (demo: not sent).`, sysConfirm: "Axira asked the client to confirm on WhatsApp (demo: not sent).",
    sysSent: "Message approved by you (demo: not sent).", logPrefix: "Talk to your CRM",
  },
};

/** Día de la semana y minutos de ahora en Puerto Rico. */
function prNow() {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Puerto_Rico", weekday: "short", hour: "numeric", minute: "numeric", hour12: false }).formatToParts(new Date());
  const get = (k: string) => parts.find((p) => p.type === k)?.value ?? "0";
  return { dow: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")), minutes: (Number(get("hour")) % 24) * 60 + Number(get("minute")) };
}

type CmdTurn = { id: number; ask: string; results: CmdResult[]; picked: boolean[][]; status: "open" | "done" | "cancelled"; applied?: number };

function CommandBar({ t, lang, state, setState, log, go }: { t: T; lang: Lang; state: St; setState: SetSt; log: (l: string) => void; go: (s: Section) => void }) {
  const c = CMD_TEXT[lang];
  const [text, setText] = useState("");
  const [turns, setTurns] = useState<CmdTurn[]>([]);
  const [listening, setListening] = useState(false);
  const [micMsg, setMicMsg] = useState("");
  const recRef = useRef<{ stop: () => void } | null>(null);

  const context = (): CmdContext => {
    const now = prNow();
    return {
      lang, todayDow: now.dow, nowMinutes: now.minutes,
      prospects: state.prospects.map((p) => ({ id: p.id, name: p.name, stage: p.stage, owner: p.owner, consent: p.consent, tier: PROFILE === "ventas" ? leadQuality(state, p.id, lang).tier : null })),
      appointments: state.appointments.map((a) => ({ id: a.id, prospectId: a.prospectId, dayOffset: a.dayOffset, time: a.time, kind: a.kind, confirmed: a.confirmed })),
      followups: state.followups.map((f) => ({ id: f.id, prospectId: f.prospectId, dueInHours: f.dueInHours, task: pick(f.task, lang), done: f.done })),
      threads: state.threads.map((th) => {
        const all = [...th.messages.map((m) => ({ from: m.from as string, text: pick(m.text, lang) })), ...th.extra.filter((e) => e.from !== "system")];
        const last = all.at(-1);
        return { prospectId: th.prospectId, lastFrom: last?.from ?? null, lastText: last?.text, unread: th.unread,
          hoursSinceClient: last?.from === "client" ? (VENTAS_SILENCE_HOURS[th.prospectId] ?? null) : null };
      }),
      usage: PROFILE === "ventas" ? METERS.filter((m) => m !== "meta_service_messages").map((m) => ({ label: t.usage.meters[m], used: state.usage[m] ?? 0, included: BASIC_LIMITS[m] })) : [],
    };
  };

  const ask = (q: string) => {
    const query = q.trim();
    if (!query) return;
    const results = interpretCommand(query, context());
    setTurns((ts) => [{ id: Date.now(), ask: query, results, picked: results.map((r) => r.kind === "plan" ? r.steps.map(() => true) : []), status: "open" as const }, ...ts].slice(0, 6));
    setText("");
  };

  const now = prNow();
  const execute = async (review: VoiceReview): Promise<VoiceOutcome> => {
    const chosen = review.results.flatMap((r, i) => r.kind === "plan" ? r.steps.filter((_, j) => review.picked[i][j]) : []);
    setState((st) => {
      let s = { ...st };
      const sys = (id: string, from: Extra["from"], text: string) => { s = { ...s, threads: s.threads.map((th) => th.prospectId === id ? { ...th, extra: [...th.extra, { from, text }] } : th) }; };
      for (const { action: a } of chosen) {
        if (a.type === "move_appointment") {
          s = { ...s, appointments: s.appointments.map((x) => x.id === a.id ? { ...x, dayOffset: a.toDayOffset, time: a.toTime, confirmed: false } : x) };
          sys(a.prospectId, "system", c.sysMoved(`${dayLabel(a.toDayOffset, now.dow, lang)} ${a.toTime}`));
        } else if (a.type === "cancel_appointment") s = { ...s, appointments: s.appointments.filter((x) => x.id !== a.id) };
        else if (a.type === "confirm_appointment") { s = { ...s, appointments: s.appointments.map((x) => x.id === a.id ? { ...x, confirmed: true } : x) }; sys(a.prospectId, "system", c.sysConfirm); }
        else if (a.type === "create_appointment") {
          const p = s.prospects.find((x) => x.id === a.prospectId)!;
          const kind = a.kind as Appointment["kind"];
          s = { ...s, appointments: [...s.appointments, { id: `a${Date.now()}${Math.random().toString(36).slice(2, 5)}`, prospectId: a.prospectId, dayOffset: a.dayOffset, time: a.time, kind,
            place: { es: p.business.es.split("·").at(-1)?.trim() ?? "", en: p.business.en.split("·").at(-1)?.trim() ?? "" }, note: { es: VENTAS_TEXT.es.agenda.kinds[kind], en: VENTAS_TEXT.en.agenda.kinds[kind] }, confirmed: false }] };
        } else if (a.type === "set_stage") s = { ...s, prospects: s.prospects.map((x) => x.id === a.prospectId ? { ...x, stage: a.stage as Stage } : x) };
        else if (a.type === "set_tier") s = { ...s, manualTiers: { ...s.manualTiers, [a.prospectId]: a.tier as LeadTier } };
        else if (a.type === "create_followup") s = { ...s, followups: [...s.followups, { id: `f${Date.now()}${Math.random().toString(36).slice(2, 5)}`, prospectId: a.prospectId, dueInHours: a.dueInHours, task: { es: a.task, en: a.task }, done: false }] };
        else if (a.type === "add_note") s = { ...s, notes: { ...s.notes, [a.prospectId]: [a.text, ...(s.notes[a.prospectId] ?? [])] } };
        else if (a.type === "assign") s = { ...s, prospects: s.prospects.map((x) => x.id === a.prospectId ? { ...x, owner: a.owner } : x) };
        else if (a.type === "send_message") { sys(a.prospectId, "agent", a.text); sys(a.prospectId, "system", c.sysSent); }
      }
      return s;
    });
    for (const st of chosen) log(`${c.logPrefix}: ${st.label}`);
    return chosen.map((st) => ({ ok: true, message: st.contactsClient ? `${st.label} (${c.demoNoSend.toLowerCase()})` : st.label }));
  };
  const apply = async (turn: CmdTurn) => {
    const out = await execute({ results: turn.results, picked: turn.picked, extra: turn.results.map(() => []) });
    setTurns((ts) => ts.map((x) => x.id === turn.id ? { ...x, status: "done", applied: out.length } : x));
  };
  const interpret = (q: string): VoiceReview => {
    const results = interpretCommand(q, context());
    return { results, picked: results.map((r) => r.kind === "plan" ? r.steps.map(() => true) : []), extra: results.map(() => []) };
  };

  const toggleMic = () => {
    if (listening) { recRef.current?.stop(); return; }
    const W = window as unknown as Record<string, unknown>;
    const Rec = (W.SpeechRecognition ?? W.webkitSpeechRecognition) as (new () => {
      lang: string; interimResults: boolean; maxAlternatives: number; start: () => void; stop: () => void;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void;
    }) | undefined;
    if (!Rec) { setMicMsg(c.noMic); return; }
    const rec = new Rec();
    rec.lang = lang === "en" ? "en-US" : "es-PR";
    rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = (e) => { const said = e.results[0]?.[0]?.transcript ?? ""; setText(said); ask(said); };
    rec.onend = () => setListening(false);
    rec.onerror = () => { setListening(false); setMicMsg(c.noMic); };
    recRef.current = rec; setMicMsg(""); setListening(true); rec.start();
  };

  const examples = COMMAND_EXAMPLES[lang].slice(0, PROFILE === "ventas" ? 4 : 2).map((e) => e.replace(/^[«“]|[»”]$/g, ""));
  return <><AxiraVoice lang={lang} interpret={interpret} execute={execute}
    access={{ state: "trial", usable: true, daysLeft: 30, endsAt: null }} demoAccess
    onRenew={async () => ({ error: lang === "en" ? "Nothing is charged in the demo. In a client's CRM this opens Stripe's secure checkout." : "En el demo no se cobra. En el CRM del cliente este botón abre el pago seguro de Stripe." })}
    examples={lang === "en" ? ["what appointments do I have tomorrow", "move Luis's appointment to Friday at 2"] : ["¿qué citas tengo mañana?", "mueve la cita de Luis al viernes a las 2"]}
    note={lang === "en" ? "Demo: nothing is sent or saved." : "Demo: no se envía nada ni se guarda."} />
  <section className="fx-card rounded-2xl border border-blue-200 bg-white p-4 shadow-sm" aria-label={c.title}>
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="font-bold">💬 {c.title}</h2>
      <p className="text-xs text-slate-600">{c.hint}</p>
    </div>
    <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={listening ? c.listening : c.placeholder} aria-label={c.title}
        className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2.5 text-base" />
      <button type="button" onClick={toggleMic} aria-pressed={listening} title={c.mic}
        className={`rounded-xl px-3 py-2.5 text-base font-semibold ${listening ? "bg-red-600 text-white" : "bg-slate-100 text-slate-800"}`}>{listening ? "⏺" : "🎤"}<span className="sr-only">{c.mic}</span></button>
      <button className="rounded-xl bg-blue-600 px-4 py-2.5 font-semibold text-white">{c.send}</button>
    </form>
    {micMsg && <p className="mt-1 text-xs text-amber-800">{micMsg}</p>}
    <div className="mt-2 flex flex-wrap gap-2">
      {examples.map((e) => <button key={e} type="button" onClick={() => ask(e)} className="rounded-full bg-blue-50 px-3 py-1 text-xs text-blue-900">{e}</button>)}
    </div>

    {turns.length > 0 && <ol className="mt-3 grid gap-3">
      {turns.map((turn) => <li key={turn.id} className="rounded-xl border border-slate-200 p-3 text-sm">
        <p className="text-slate-500"><strong>{c.you}:</strong> {turn.ask}</p>
        {turn.results.map((r, i) => <div key={i} className="mt-2">
          <p className="font-semibold">{r.title}</p>
          {r.kind !== "plan" && r.lines.length > 0 && <ul className="mt-1 grid gap-1">{r.lines.map((l, j) => <li key={j} className={r.kind === "unknown" && j > 0 ? "text-blue-800" : ""}>
            {r.kind === "unknown" && j > 0 ? <button type="button" className="text-left underline" onClick={() => ask(l.replace(/^[«“]|[»”]$/g, ""))}>{l}</button> : <>• {l}</>}</li>)}</ul>}
          {r.kind === "plan" && <>
            <ul className="mt-1 grid gap-1">{r.steps.map((s, j) => <li key={j}>
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" disabled={turn.status !== "open"} checked={turn.picked[i][j]}
                  onChange={(e) => setTurns((ts) => ts.map((x) => x.id === turn.id ? { ...x, picked: x.picked.map((row, ri) => ri === i ? row.map((v, rj) => rj === j ? e.target.checked : v) : row) } : x))} />
                <span>{s.label}{s.contactsClient && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-950">{c.contacts}</span>}</span>
              </label></li>)}</ul>
            {r.warnings.map((w, j) => <p key={j} className="mt-1 text-xs text-amber-800">⚠ {w}</p>)}
            {r.steps.some((s) => s.contactsClient) && <p className="mt-1 text-xs text-slate-500">{c.demoNoSend}</p>}
            {turn.status === "open" && <div className="mt-2 flex gap-2">
              <button type="button" className="rounded-lg bg-green-700 px-3 py-1.5 font-semibold text-white disabled:opacity-50" disabled={!turn.picked[i].some(Boolean)} onClick={() => apply(turn)}>✓ {c.approve(turn.picked.flat().filter(Boolean).length)}</button>
              <button type="button" className="rounded-lg px-3 py-1.5" onClick={() => setTurns((ts) => ts.map((x) => x.id === turn.id ? { ...x, status: "cancelled" } : x))}>{c.cancel}</button>
            </div>}
          </>}
        </div>)}
        {turn.status === "done" && <p className="mt-2 font-semibold text-green-800">✓ {c.done(turn.applied ?? 0)} {turn.results.some((r) => r.kind === "plan" && r.steps.some((s) => s.action.type.includes("appointment"))) && PROFILE === "ventas"
          && <button type="button" className="ml-1 underline" onClick={() => go("agenda")}>{t.sections.agenda} →</button>}</p>}
        {turn.status === "cancelled" && <p className="mt-2 text-slate-500">{c.cancelled}</p>}
      </li>)}
    </ol>}
  </section></>;
}

// ───────────── Axira por canal, seguimiento automático, bajas y "Avísame hablando" (igual que el CRM real) ─────────────
const AX = {
  es: {
    section: "Axira por canal",
    title: "Axira por canal",
    intro: "Decide en qué canales Axira contesta sola y en cuáles le das seguimiento automático. Si la pausas, los mensajes llegan igual y tú contestas.",
    replies: "Contesta sola", follow: "Seguimiento automático", on: "ENCENDIDO", off: "APAGADO",
    calls: "Llamadas", callsNote: "Axira contesta las llamadas; se controla en la central telefónica.", active: "Activa",
    sms: "Texto (SMS)", soon: "Próximamente",
    followNote: "Si el cliente no contesta en 4 horas, Axira le escribe UN recordatorio (de 8 a. m. a 8 p. m., dentro de las 24 horas de WhatsApp). Nunca a quien pidió la baja.",
    pausedNote: (c: string) => `Axira está en pausa en ${c}: el mensaje lo envías tú.`,
    sendMine: "Enviar como mío",
    optTitle: "Bajas (no recibir mensajes)", optIntro: "Quien dice «no me interesa», «baja» o «stop» queda aquí: Axira no le escribe ni le manda campañas.",
    optNone: "Nadie ha pedido la baja.", restore: "Volver a permitir",
    alertTitle: "Avísame hablando", alertIntro: "Con el CRM abierto, Axira te avisa en voz alta: citas que empiezan pronto, clientes esperando, seguimientos vencidos y filtros por cambiar.",
    alertTry: "Escuchar los avisos ahora", alertNone: "No hay nada que avisar ahora mismo.",
    logChannel: (c: string, on: boolean) => `Axira ${on ? "encendida" : "en pausa"} en ${c}`,
    logFollow: (c: string, on: boolean) => `Seguimiento automático ${on ? "encendido" : "apagado"} en ${c}`,
    logOpt: (n: string) => `${n} puede volver a recibir mensajes`,
    logAlerts: (on: boolean) => `Avísame hablando ${on ? "encendido" : "apagado"}`,
    aAppt: (n: string, h: string) => `${n} tiene cita hoy a las ${h}.`,
    aWaiting: (n: number) => `${n === 1 ? "Un cliente te escribió y espera" : `${n} clientes te escribieron y esperan`} respuesta.`,
    aOverdue: (n: number) => `${n === 1 ? "Tienes un seguimiento vencido" : `Tienes ${n} seguimientos vencidos`}.`,
    aRefill: (n: string) => `A ${n} le toca el cambio de filtro.`,
  },
  en: {
    section: "Axira by channel",
    title: "Axira by channel",
    intro: "Choose where Axira replies on her own and where she follows up automatically. If you pause her, messages still arrive and you reply.",
    replies: "Replies on her own", follow: "Automatic follow-up", on: "ON", off: "OFF",
    calls: "Calls", callsNote: "Axira answers calls; it's managed in the phone system.", active: "Active",
    sms: "Text (SMS)", soon: "Coming soon",
    followNote: "If the client doesn't reply in 4 hours, Axira sends ONE reminder (8 a.m.–8 p.m., within WhatsApp's 24-hour window). Never to anyone who opted out.",
    pausedNote: (c: string) => `Axira is paused on ${c}: you send this message.`,
    sendMine: "Send as mine",
    optTitle: "Opt-outs (no messages)", optIntro: "Anyone who says “not interested”, “unsubscribe” or “stop” lands here: Axira won't write or send campaigns.",
    optNone: "Nobody has opted out.", restore: "Allow again",
    alertTitle: "Tell me out loud", alertIntro: "With the CRM open, Axira tells you out loud: appointments starting soon, clients waiting, overdue follow-ups and filters due.",
    alertTry: "Hear the alerts now", alertNone: "Nothing to report right now.",
    logChannel: (c: string, on: boolean) => `Axira ${on ? "on" : "paused"} on ${c}`,
    logFollow: (c: string, on: boolean) => `Automatic follow-up ${on ? "on" : "off"} on ${c}`,
    logOpt: (n: string) => `${n} can receive messages again`,
    logAlerts: (on: boolean) => `Tell me out loud ${on ? "on" : "off"}`,
    aAppt: (n: string, h: string) => `${n} has an appointment today at ${h}.`,
    aWaiting: (n: number) => `${n === 1 ? "A client wrote and is waiting" : `${n} clients wrote and are waiting`} for a reply.`,
    aOverdue: (n: number) => `${n === 1 ? "You have an overdue follow-up" : `You have ${n} overdue follow-ups`}.`,
    aRefill: (n: string) => `${n} is due for a filter change.`,
  },
};

function demoAlerts(state: St, lang: Lang): string[] {
  const a = AX[lang];
  const first = (id: string) => state.prospects.find((p) => p.id === id)?.name.replace(" (demo)", "").split(" ")[0] ?? "";
  const out: string[] = [];
  const now = prNow();
  const soon = state.appointments.filter((x) => x.dayOffset === 0 && timeToMinutes(x.time) !== null && (timeToMinutes(x.time) as number) >= now.minutes)
    .sort((x, y) => (timeToMinutes(x.time) as number) - (timeToMinutes(y.time) as number))[0];
  if (soon) out.push(a.aAppt(first(soon.prospectId), soon.time));
  const waiting = state.threads.filter((th) => th.unread > 0).length;
  if (waiting) out.push(a.aWaiting(waiting));
  const overdue = state.followups.filter((f) => !f.done && f.dueInHours < 0).length;
  if (overdue) out.push(a.aOverdue(overdue));
  if (state.inventory.some((i) => i.refillMonths)) state.prospects.filter((p) => p.stage === "cliente").slice(0, 1).forEach((p) => out.push(a.aRefill(first(p.id))));
  return out;
}

function speakOut(text: string, lang: Lang) {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth) return;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const want = lang === "en" ? "en" : "es";
  const voices = synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith(want));
  const v = voices.find((x) => /karina|paloma|es-pr|es-us/i.test(`${x.name} ${x.lang}`)) ?? voices[0];
  if (v) u.voice = v;
  u.lang = v?.lang ?? (lang === "en" ? "en-US" : "es-US");
  synth.speak(u);
}

function Switch({ on, label, onClick, a }: { on: boolean; label: string; onClick?: () => void; a: typeof AX["es"] }) {
  const style = { background: on ? "#16a34a" : "#475569" };
  return <button type="button" disabled={!onClick} aria-pressed={on} onClick={onClick} className="grid w-36 justify-items-center gap-1 text-xs font-semibold text-slate-700 disabled:opacity-60">
    <span>{label}</span>
    <span className="relative inline-block h-6 w-11 rounded-full transition" style={style}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
    </span>
    <span>{on ? a.on : a.off}</span>
  </button>;
}

function AxiraPanel({ lang, t, state, setState, log, openContact }: { lang: Lang; t: T; state: St; setState: SetSt; log: (l: string) => void; openContact: (id: string) => void }) {
  const a = AX[lang];
  const [alertsOn, setAlertsOn] = useState(false);
  const [last, setLast] = useState("");
  const said = useRef<Set<string>>(new Set());
  const stRef = useRef(state);
  useEffect(() => { stRef.current = state; }, [state]);
  useEffect(() => {
    if (!alertsOn) return;
    const check = () => {
      const fresh = demoAlerts(stRef.current, lang).filter((x) => !said.current.has(x));
      if (!fresh.length) return;
      fresh.forEach((x) => said.current.add(x));
      const text = fresh.join(" ");
      setLast(text); speakOut(text, lang);
    };
    check(); const id = window.setInterval(check, 60_000);
    return () => window.clearInterval(id);
  }, [alertsOn, lang]);
  const flip = (ch: string, key: "on" | "follow") => {
    const cur = state.channels[ch];
    const next = !cur[key];
    setState((st) => ({ ...st, channels: { ...st.channels, [ch]: { ...st.channels[ch], [key]: next } } }));
    log(key === "on" ? a.logChannel(t.channels[ch], next) : a.logFollow(t.channels[ch], next));
  };
  const optedOut = state.prospects.filter((p) => !p.consent);
  const card = "rounded-2xl bg-white p-5 shadow-sm";
  return <div className="grid gap-4">
    <section className={card}>
      <h2 className="text-lg font-bold">{a.title}</h2>
      <p className="mt-1 text-sm text-slate-600">{a.intro}</p>
      <ul className="mt-4 grid gap-3">
        {(["whatsapp", "messenger", "instagram"] as const).map((ch) => <li key={ch} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
          <strong className="min-w-28">{t.channels[ch]}</strong>
          <span className="flex flex-wrap gap-4">
            <Switch a={a} label={a.replies} on={state.channels[ch].on} onClick={() => flip(ch, "on")} />
            <Switch a={a} label={a.follow} on={state.channels[ch].follow} onClick={() => flip(ch, "follow")} />
          </span>
        </li>)}
        <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
          <span><strong>{a.calls}</strong><span className="block text-xs text-slate-500">{a.callsNote}</span></span>
          <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-bold text-green-800">{a.active}</span>
        </li>
        <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
          <strong>{a.sms}</strong><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">{a.soon}</span>
        </li>
      </ul>
      <p className="mt-3 text-xs text-slate-500">{a.followNote}</p>
    </section>

    <section className={card}>
      <h2 className="text-lg font-bold">🔔 {a.alertTitle}</h2>
      <p className="mt-1 text-sm text-slate-600">{a.alertIntro}</p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <Switch a={a} label={a.alertTitle} on={alertsOn} onClick={() => { const n = !alertsOn; setAlertsOn(n); said.current.clear(); log(a.logAlerts(n)); }} />
        <button type="button" className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white" onClick={() => {
          const list = demoAlerts(state, lang); const text = list.length ? list.join(" ") : a.alertNone; setLast(text); speakOut(text, lang);
        }}>🔊 {a.alertTry}</button>
      </div>
      {last && <p className="mt-3 rounded-lg bg-blue-50 p-3 text-sm text-blue-900">{last}</p>}
    </section>

    <section className={card}>
      <h2 className="text-lg font-bold">{a.optTitle}</h2>
      <p className="mt-1 text-sm text-slate-600">{a.optIntro}</p>
      {optedOut.length ? <ul className="mt-3 grid gap-2">{optedOut.map((p) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3">
        <button type="button" className="text-left font-semibold text-blue-700 underline" onClick={() => openContact(p.id)}>{p.name}</button>
        <button type="button" className="rounded-lg px-3 py-1.5 text-sm" onClick={() => {
          setState((st) => ({ ...st, prospects: st.prospects.map((x) => x.id === p.id ? { ...x, consent: true } : x) })); log(a.logOpt(p.name));
        }}>{a.restore}</button>
      </li>)}</ul> : <p className="mt-3 text-sm text-slate-500">{a.optNone}</p>}
    </section>
  </div>;
}

// ───────────── Axira con IA real: Axira Asiste por contacto y "Habla con Axira" por voz ─────────────
// La IA solo recibe los datos ficticios del demo (lo que ves en pantalla). No envía nada a nadie.
const IA = {
  es: {
    asisteTitle: "Axira Asiste (IA)", asisteIntro: "Pregúntale a Axira sobre este cliente: lee la conversación y te aconseja.",
    asisteSugs: ["¿Qué le contesto?", "¿Está interesado de verdad?", "¿Qué hago para cerrar la venta?", "Redáctale un seguimiento amable."],
    placeholder: "Escribe tu pregunta…", ask: "Preguntar", thinking: "Axira está pensando…", useDraft: "Usar el mensaje como borrador",
    liveBtn: "Habla con Axira (IA)", liveTitle: "Axira en vivo", liveIntro: "Pregúntale lo que quieras del negocio: a quién atender primero, cómo va el día o qué decirle a un cliente.",
    talk: "Tocar y hablar", listening: "Te escucho…", speaking: "Hablando…", stop: "Parar", close: "Cerrar", noMic: "Este navegador no reconoce la voz; escribe la pregunta.",
    liveSugs: ["¿A quién atiendo primero hoy?", "¿Cómo va el negocio?", "¿Qué clientes están por cerrar?"],
    note: "Demo con IA real y datos ficticios. Axira no envía mensajes: tú apruebas.",
  },
  en: {
    asisteTitle: "Axira Assist (AI)", asisteIntro: "Ask Axira about this client: she reads the conversation and advises you.",
    asisteSugs: ["What should I reply?", "Are they really interested?", "How do I close the sale?", "Draft a friendly follow-up."],
    placeholder: "Type your question…", ask: "Ask", thinking: "Axira is thinking…", useDraft: "Use the message as draft",
    liveBtn: "Talk to Axira (AI)", liveTitle: "Axira live", liveIntro: "Ask anything about the business: who to attend first, how the day is going or what to tell a client.",
    talk: "Tap and talk", listening: "Listening…", speaking: "Speaking…", stop: "Stop", close: "Close", noMic: "This browser can't recognize speech; type the question.",
    liveSugs: ["Who should I attend first today?", "How is the business doing?", "Which clients are close to buying?"],
    note: "Demo with real AI and fictional data. Axira doesn't send messages: you approve.",
  },
};

function demoContext(state: St, lang: Lang, contactId?: string, messages?: Extra[]): string {
  const stages = demoText(lang).stages as Record<string, string>;
  const name = (id: string) => state.prospects.find((p) => p.id === id)?.name ?? id;
  const lines: string[] = [];
  const now = prNow();
  lines.push(`Hora actual en Puerto Rico: ${minutesToTime(now.minutes)}.`);
  lines.push("CLIENTES:");
  for (const p of state.prospects) {
    const th = state.threads.find((x) => x.prospectId === p.id);
    lines.push(`- ${p.name} | ${pick(p.business, lang)} | canal ${p.channel} | etapa ${stages[p.stage] ?? p.stage}${p.consent ? "" : " | PIDIÓ LA BAJA (no escribirle)"}${th?.unread ? ` | ${th.unread} mensaje(s) sin contestar` : ""} | nota: ${pick(p.note, lang)}`);
  }
  const fu = state.followups.filter((f) => !f.done);
  if (fu.length) { lines.push("SEGUIMIENTOS:"); fu.forEach((f) => lines.push(`- ${name(f.prospectId)}: ${pick(f.task, lang)} (${f.dueInHours < 0 ? `vencido hace ${-f.dueInHours} h` : `en ${f.dueInHours} h`})`)); }
  if (state.appointments.length) { lines.push("CITAS:"); state.appointments.forEach((a) => lines.push(`- ${name(a.prospectId)}: ${a.dayOffset === 0 ? "hoy" : a.dayOffset === 1 ? "mañana" : `en ${a.dayOffset} días`} ${a.time}, ${a.kind}, ${pick(a.place, lang)}${a.confirmed ? ", confirmada" : ""}`)); }
  if (state.inventory.length) { lines.push("INVENTARIO:"); state.inventory.forEach((i) => lines.push(`- ${pick(i.name, lang)}: ${i.stock} (mínimo ${i.min})${i.price != null ? `, $${i.price}` : ", precio lo confirma el vendedor"}`)); }
  if (contactId && messages?.length) {
    lines.push(`CONVERSACIÓN CON ${name(contactId)} (la más reciente al final):`);
    messages.filter((m) => m.from !== "system").slice(-14).forEach((m) => lines.push(`${m.from === "client" ? "Cliente" : m.from === "axira" ? "Axira" : "Vendedor"}: ${m.text}`));
  }
  return lines.join("\n").slice(0, 8800);
}

async function askDemo(body: { question: string; context: string; mode: "asiste" | "voz"; language: Lang; history?: Array<{ role: "user" | "assistant"; text: string }> }) {
  try {
    const r = await fetch("/api/autopilot/demo-axira", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({})) as { ok?: boolean; text?: string; error?: string };
    return d.ok && d.text ? { ok: true as const, text: d.text } : { ok: false as const, error: d.error ?? "Axira no pudo contestar." };
  } catch { return { ok: false as const, error: "Sin conexión con Axira." }; }
}

function AsisteDemo({ lang, state, contactId, messages, canUse, onUse }: { lang: Lang; state: St; contactId: string; messages: Extra[]; canUse: boolean; onUse: (t: string) => void }) {
  const c = IA[lang];
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [ans, setAns] = useState<{ id: string; q: string; text: string; error?: boolean } | null>(null);
  const shown = ans?.id === contactId ? ans : null;
  const draft = shown && !shown.error ? shown.text.match(/Mensaje:\s*[«"“]?([\s\S]+?)[»"”]?\s*$/m)?.[1]?.trim() : null;
  const ask = async (question: string) => {
    if (!question.trim() || busy) return;
    setBusy(true);
    const r = await askDemo({ question, context: demoContext(state, lang, contactId, messages), mode: "asiste", language: lang });
    setAns({ id: contactId, q: question, text: r.ok ? r.text : r.error, error: !r.ok }); setBusy(false); setQ("");
  };
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="flex w-fit items-center gap-2 rounded-full bg-gradient-to-r from-violet-600 to-blue-600 px-3 py-1.5 text-sm font-semibold text-white">✨ {c.asisteTitle}</button>;
  return <div className="grid gap-2 rounded-xl border border-violet-500/40 bg-slate-950 p-3 text-sm text-white">
    <div className="flex items-center justify-between gap-2"><strong>✨ {c.asisteTitle}</strong><button type="button" className="text-xs underline" onClick={() => setOpen(false)}>{c.close}</button></div>
    <p className="text-xs">{c.asisteIntro}</p>
    <div className="flex flex-wrap gap-2">{c.asisteSugs.map((s) => <button key={s} type="button" disabled={busy} onClick={() => ask(s)} className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white">{s}</button>)}</div>
    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void ask(q); }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={600} placeholder={c.placeholder} className="min-w-0 flex-1 rounded-lg bg-white/10 px-3 py-2 text-white placeholder:text-slate-400" />
      <button type="submit" disabled={busy || !q.trim()} className="rounded-lg bg-violet-600 px-3 py-2 font-semibold text-white disabled:opacity-50">{c.ask}</button>
    </form>
    {busy && <p className="text-xs italic">{c.thinking}</p>}
    {shown && <div className={`rounded-lg p-3 ${shown.error ? "bg-amber-500/20 text-amber-200" : "bg-white/10 text-white"}`}>
      <p className="text-xs font-semibold text-violet-300">{shown.q}</p>
      <p className="mt-1 whitespace-pre-line">{shown.text}</p>
      {draft && canUse && <button type="button" className="mt-2 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white" onClick={() => onUse(draft)}>{c.useDraft}</button>}
    </div>}
    <p className="text-[11px] text-slate-400">{c.note}</p>
  </div>;
}

type Rec = { start: () => void; abort: () => void; stop: () => void; lang: string; interimResults: boolean; maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };

function AxiraLiveDemo({ lang, state }: { lang: Lang; state: St }) {
  const c = IA[lang];
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<"idle" | "listening" | "thinking" | "speaking">("idle");
  const [chat, setChat] = useState<Array<{ role: "user" | "assistant"; text: string }>>([]);
  const [typed, setTyped] = useState("");
  const [err, setErr] = useState("");
  const recRef = useRef<Rec | null>(null);
  const stRef = useRef(state);
  useEffect(() => { stRef.current = state; }, [state]);
  useEffect(() => () => { recRef.current?.abort(); if (typeof window !== "undefined") window.speechSynthesis?.cancel(); }, []);

  const say = (text: string) => {
    const synth = window.speechSynthesis;
    if (!synth) { setPhase("idle"); return; }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/[*#•]/g, ""));
    const want = lang === "en" ? "en" : "es";
    const voices = synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith(want));
    const v = voices.find((x) => /karina|paloma|es-pr|es-us/i.test(`${x.name} ${x.lang}`)) ?? voices[0];
    if (v) u.voice = v;
    u.lang = v?.lang ?? (lang === "en" ? "en-US" : "es-US");
    // Si el equipo no tiene voz instalada, el navegador no avisa que terminó: se libera solo.
    const guard = window.setTimeout(() => setPhase((p) => p === "speaking" ? "idle" : p), 4000 + text.length * 90);
    u.onend = () => { window.clearTimeout(guard); setPhase("idle"); }; u.onerror = u.onend;
    setPhase("speaking"); synth.speak(u);
  };
  const ask = async (question: string) => {
    if (!question.trim()) return;
    setErr(""); setPhase("thinking");
    const history = chat.slice(-6);
    setChat((h) => [...h, { role: "user", text: question }]);
    const r = await askDemo({ question, context: demoContext(stRef.current, lang), mode: "voz", language: lang, history });
    if (!r.ok) { setErr(r.error); setPhase("idle"); return; }
    setChat((h) => [...h, { role: "assistant", text: r.text }]);
    say(r.text);
  };
  const listen = () => {
    const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const R = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!R) { setErr(c.noMic); return; }
    window.speechSynthesis?.cancel();
    const rec = new R();
    rec.lang = lang === "en" ? "en-US" : "es-PR"; rec.interimResults = false; rec.maxAlternatives = 1;
    let heard = "";
    rec.onresult = (e) => { heard = e.results[0]?.[0]?.transcript ?? ""; };
    rec.onerror = () => setPhase("idle");
    rec.onend = () => { if (heard.trim()) void ask(heard); else setPhase("idle"); };
    recRef.current = rec; setErr(""); setPhase("listening"); rec.start();
  };
  const stop = () => { recRef.current?.abort(); window.speechSynthesis?.cancel(); setPhase("idle"); };

  if (!open) return <button type="button" onClick={() => { setOpen(true); window.speechSynthesis?.getVoices(); }}
    className="flex w-fit items-center gap-2 justify-self-start rounded-full bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-sm font-bold text-white shadow">🟣 {c.liveBtn}</button>;
  const orb = phase === "listening" ? "scale-110 animate-pulse" : phase === "thinking" ? "animate-spin" : phase === "speaking" ? "animate-pulse" : "";
  return <section className="grid gap-3 rounded-2xl bg-slate-950 p-5 text-white shadow-lg">
    <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-bold">{c.liveTitle}</h2>
      <button type="button" className="rounded-lg bg-white/10 px-3 py-1 text-sm" onClick={() => { stop(); setOpen(false); }}>{c.close}</button></div>
    <p className="text-sm text-slate-300">{c.liveIntro}</p>
    <div className="flex flex-col items-center gap-3 py-2">
      <button type="button" aria-label={c.talk} onClick={phase === "idle" ? listen : stop}
        className={`h-28 w-28 rounded-full bg-[radial-gradient(circle_at_35%_30%,#c4b5fd,#7c3aed_45%,#1e3a8a)] shadow-[0_0_40px_rgba(124,58,237,.6)] transition ${orb}`} />
      <span className="text-sm font-semibold">{phase === "listening" ? c.listening : phase === "thinking" ? IA[lang].thinking : phase === "speaking" ? c.speaking : c.talk}</span>
      {phase !== "idle" && <button type="button" className="rounded-lg bg-white/10 px-3 py-1 text-xs" onClick={stop}>{c.stop}</button>}
    </div>
    <div className="flex flex-wrap gap-2">{c.liveSugs.map((s) => <button key={s} type="button" disabled={phase !== "idle"} onClick={() => ask(s)} className="rounded-full bg-white/10 px-3 py-1 text-xs">{s}</button>)}</div>
    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = typed; setTyped(""); void ask(v); }}>
      <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={600} placeholder={c.placeholder} className="min-w-0 flex-1 rounded-lg bg-white/10 px-3 py-2 text-white placeholder:text-slate-400" />
      <button type="submit" disabled={phase !== "idle" || !typed.trim()} className="rounded-lg bg-violet-600 px-3 py-2 text-sm font-semibold disabled:opacity-50">{c.ask}</button>
    </form>
    {err && <p className="rounded-lg bg-amber-500/20 p-2 text-sm text-amber-200">{err}</p>}
    {chat.length > 0 && <ul className="grid max-h-64 gap-2 overflow-y-auto text-sm">{chat.slice(-8).map((m, i) => <li key={i} className={m.role === "user" ? "justify-self-end rounded-xl bg-blue-600 px-3 py-2" : "rounded-xl bg-white/10 px-3 py-2"}>{m.text}</li>)}</ul>}
    <p className="text-[11px] text-slate-400">{c.note}</p>
  </section>;
}
