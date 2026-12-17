"use client";
// "Habla con tu CRM": una barra para pedir las cosas (escritas o dictadas) en vez de buscar botones.
// Las consultas se contestan de una vez. Lo que cambia algo sale como plan y solo se aplica al aprobarlo.
// Desde aquí no se le escribe a ningún cliente.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { interpretCommand, timeToMinutes } from "../../lib/crm-commands.js";
import { describeCheck, localDateString, localParts, localToUtc } from "../../lib/crm/agenda.mjs";
import { Contact, STAGES, isClosed, phoneKey } from "../../lib/crm/model";
import { runCommandSteps, type CommandStep } from "./command-actions";
import { previewCrmTemplates, queueCrmWhatsApp, sendCrmTemplate, sendCrmWhatsApp } from "./whatsapp-reply";
import AxiraVoice, { type VoiceAccess, type VoiceOutcome, type VoiceReview } from "../../components/AxiraVoice";
import { startVoiceCheckout, startVoiceTrial } from "./voice-access";
import { askAxiraCommand, type ChatTurn, type CommandSnapshot } from "./command-ai";
import { isSimpleCommand } from "../../lib/axira-command-ai.mjs";
import AxiraAlerts from "./AxiraAlerts";
import "./command-bar.css";
import AxiraContactList from "../../components/AxiraContactList";

export type CrmAppt = { id: string; startsAt: string; name: string; phone: string; company: string; reason: string; status: string };
type CmdResult = ReturnType<typeof interpretCommand>[number];
type CmdContext = Parameters<typeof interpretCommand>[1];
type Plan = Extract<CmdResult, { kind: "plan" }>;
type Step = Plan["steps"][number];
type Turn = { id: number; ask: string; results: CmdResult[]; picked: boolean[][]; extra: string[][]; status: "thinking" | "open" | "working" | "done" | "cancelled"; outcome?: { ok: boolean; message: string }[] };

const STAGE_WORDS: Record<string, string[]> = {
  "Nuevo": ["nuevo", "nueva"], "Seguimiento": ["seguimiento"], "Contactado": ["contactado", "contactada"],
  "Interesado": ["interesado", "interesada"], "Cita agendada": ["cita agendada"], "Cotización enviada": ["cotizacion enviada", "cotizacion", "cotizado", "cotizada"],
  "Negociación": ["negociacion", "negociando"], "Vendido": ["vendido", "vendida", "cliente", "cerrado", "cerrada", "venta"], "Perdido": ["perdido", "perdida"],
};
const OPEN = STAGES.filter((s) => s !== "Vendido" && s !== "Perdido") as string[];
const SUPPORTED = new Set(["send_message", "send_template", "set_stage", "assign", "add_note", "create_followup", "move_appointment", "cancel_appointment", "confirm_appointment", "create_appointment"]);
const ACTIVE = new Set(["agendada", "confirmada"]);
const DAY = 86_400_000;

function displayName(c: Contact) {
  if (c.name !== "Contacto de WhatsApp" && c.name !== "Contacto sin identificar") return c.name;
  return c.notes.match(/Nombre de perfil\s*\(sin verificar\):\s*([^\n\r]+)/i)?.[1]?.trim() || c.name;
}
const show12 = (min: number) => `${((Math.floor(min / 60) + 11) % 12) + 1}:${String(min % 60).padStart(2, "0")} ${min < 720 ? "AM" : "PM"}`;
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

export default function CrmCommandBar({ mode, contacts, appointments, setDemoRows, showBar = true, voiceAccess, solo = false, onOpenContact }: {
  mode: "live" | "demo"; contacts: Contact[]; appointments: CrmAppt[]; setDemoRows: (fn: (rows: Contact[]) => Contact[]) => void; showBar?: boolean; voiceAccess?: VoiceAccess; solo?: boolean;
  onOpenContact?: (prospectId: string, call?: { mode: "axira" | "empresa"; goal: string }) => void;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [listening, setListening] = useState(false);
  const [micMsg, setMicMsg] = useState("");
  // Lista de contactos de la última respuesta de Axira: va en la página (no dentro de la ventana de Axira) para no tapar el CRM.
  const [list, setList] = useState<{ title: string; contacts: NonNullable<Extract<CmdResult, { kind: "answer" }>["contacts"]> } | null>(null);
  const showList = () => { if (typeof document !== "undefined") document.getElementById("axira-lista")?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const recRef = useRef<{ stop: () => void } | null>(null);
  const fromBar = useRef(false); // la pregunta vino de la barra de texto (no de la ventana de voz)

  // ---------- Fechas en hora de Puerto Rico ----------
  const todayKey = () => { const p = localParts(new Date()); return Date.UTC(p.y, p.mo - 1, p.d); };
  const offsetOf = (iso: string) => { const p = localParts(new Date(iso)); return Math.round((Date.UTC(p.y, p.mo - 1, p.d) - todayKey()) / DAY); };
  const dateFor = (offset: number) => { const d = new Date(todayKey() + offset * DAY); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`; };

  // ---------- Citas: en el CRM real vienen de la agenda; en el demo, de los contactos con "Cita agendada" ----------
  type A = { id: string; prospectId: string; dayOffset: number; time: string; kind: string; confirmed: boolean; startsAt: string };
  const byPhone = new Map(contacts.filter((c) => c.phone).map((c) => [phoneKey(c.phone), c.id]));
  const extraPeople: { id: string; name: string; stage: string }[] = [];
  const appts: A[] = mode === "live"
    ? appointments.filter((a) => ACTIVE.has(a.status)).map((a) => {
        let pid = a.phone ? byPhone.get(phoneKey(a.phone)) : undefined;
        if (!pid) { pid = `appt-${a.id}`; extraPeople.push({ id: pid, name: a.name || "Cita sin nombre", stage: "Cita agendada" }); }
        const p = localParts(new Date(a.startsAt));
        return { id: a.id, prospectId: pid, dayOffset: offsetOf(a.startsAt), time: show12(p.min), kind: a.reason || "Cita", confirmed: a.status === "confirmada", startsAt: a.startsAt };
      })
    : contacts.filter((c) => c.stage === "Cita agendada" && c.followUpAt).map((c) => {
        const p = localParts(new Date(c.followUpAt!));
        return { id: `c-${c.id}`, prospectId: c.id, dayOffset: offsetOf(c.followUpAt!), time: show12(p.min), kind: "Cita", confirmed: /cita confirmada/i.test(c.notes), startsAt: c.followUpAt! };
      });
  const upcoming = appts.filter((a) => a.dayOffset >= 0 && a.dayOffset <= 13);

  const context = (): CmdContext => {
    const now = Date.now();
    const p = localParts(new Date());
    return {
      lang: "es", todayDow: p.dow, nowMinutes: p.min,
      prospects: [...contacts.map((c) => ({ id: c.id, name: displayName(c), stage: c.stage, owner: c.assignee || null })), ...extraPeople],
      appointments: upcoming,
      followups: contacts.filter((c) => c.followUpAt && !isClosed(c)).map((c) => ({ id: c.id, prospectId: c.id, dueInHours: Math.round((new Date(c.followUpAt!).getTime() - now) / 3600_000), task: c.nextAction, done: false })),
      threads: contacts.map((c) => {
        const last = c.messages[0];
        const lastIn = c.messages.find((m) => m.incoming);
        return { prospectId: c.id, lastFrom: c.unread > 0 ? "client" : last ? (last.incoming ? "client" : "agent") : null, lastText: (c.unread > 0 ? lastIn : last)?.text, unread: c.unread,
          hoursSinceClient: lastIn && (c.unread > 0 || last?.incoming) ? Math.round((now - new Date(lastIn.at).getTime()) / 3600_000) : null };
      }),
      stageWords: STAGE_WORDS, openStages: OPEN, notifyOnMove: false, confirmSendsMessage: false,
    };
  };

  // Revisa contra las reglas de la agenda (horario, 2 h de aviso, choques) y quita lo que esta barra no hace todavía.
  const review = (results: CmdResult[]) => {
    const busy = appts.map((a) => ({ id: a.id, starts_at: a.startsAt, ends_at: new Date(new Date(a.startsAt).getTime() + 30 * 60_000).toISOString() }));
    const extra: string[][] = []; const picked: boolean[][] = [];
    const out = results.map((r, i) => {
      extra[i] = []; picked[i] = [];
      if (r.kind !== "plan") return r;
      const steps: Step[] = [];
      for (const s of r.steps) {
        const a = s.action;
        if (!SUPPORTED.has(a.type)) { extra[i].push("Las etiquetas del filtro todavía no están en este CRM."); continue; }
        if ("prospectId" in a && a.prospectId.startsWith("appt-") && !a.type.includes("appointment")) { extra[i].push(`${s.label}: esa persona está solo en la agenda, no en los contactos.`); continue; }
        if (a.type === "create_appointment" && a.prospectId.startsWith("appt-")) { extra[i].push("Para agendar, la persona tiene que estar en los contactos."); continue; }
        let ok = true;
        if (mode === "live" && (a.type === "move_appointment" || a.type === "create_appointment")) {
          const day = a.type === "move_appointment" ? a.toDayOffset : a.dayOffset;
          const min = timeToMinutes(a.type === "move_appointment" ? a.toTime : a.time) ?? 0;
          const chk = describeCheck(dateFor(day), hhmm(min), busy.filter((b) => a.type !== "move_appointment" || b.id !== a.id));
          if (!chk.disponible) { ok = false; extra[i].push(`${s.label.split(":")[0]}: ${chk.motivo}.${chk.alternativas?.length ? ` Libres: ${chk.alternativas.map((x: { texto: string }) => x.texto).join("; ")}.` : ""}`); }
        }
        steps.push(s); picked[i].push(ok);
      }
      return { ...r, steps };
    });
    return { results: out, extra, picked };
  };

  // Si el cliente lleva más de 24 h sin escribir, WhatsApp no deja texto libre: el paso se cambia por la plantilla
  // ANTES de aprobar, con el texto exacto que le va a llegar.
  const withTemplates = async (results: CmdResult[]) => {
    const ids = results.flatMap((r) => r.kind === "plan" ? r.steps.flatMap((s) => s.action.type === "send_message" ? [s.action.prospectId] : []) : []);
    const closed = mode === "live" && ids.length ? await previewCrmTemplates(ids).catch(() => ({}) as Awaited<ReturnType<typeof previewCrmTemplates>>) : {};
    const notes: string[][] = [];
    const out = results.map((r, i) => {
      notes[i] = [];
      if (r.kind !== "plan") return r;
      const seen = new Set<string>();
      const steps = r.steps.flatMap((s): Step[] => {
        const a = s.action;
        if (a.type !== "send_message" || !closed[a.prospectId]) return [s];
        const t = closed[a.prospectId], contact = byId.get(a.prospectId), name = contact ? displayName(contact) : "ese cliente";
        if (!t.text) { notes[i].push(`No se le puede escribir a ${name}: ${t.error ?? "WhatsApp no lo permite."}`); return []; }
        if (seen.has(a.prospectId)) return [];
        seen.add(a.prospectId);
        notes[i].push(`${name} lleva más de 24 horas sin escribir y WhatsApp no deja enviar tu texto todavía. Le envío ahora la plantilla aprobada y tu mensaje queda EN ESPERA: sale solo en cuanto conteste. Meta cobra menos de medio centavo por la plantilla (alrededor de $0.004).`);
        return [{ ...s, action: { type: "send_template", prospectId: a.prospectId, text: t.text, pending: a.text }, label: `Enviarle a ${name} la plantilla ahora: «${t.text}» y dejar en espera tu mensaje (sale cuando conteste): «${a.text}»` }];
      });
      return { ...r, steps };
    });
    const rev = review(out);
    return { ...rev, extra: rev.extra.map((e, i) => [...notes[i], ...e]) };
  };

  const ask = async (q: string) => {
    const query = q.trim();
    if (!query) return;
    const id = Date.now();
    setText("");
    setTurns((ts) => [{ id, ask: query, results: [], picked: [], extra: [], status: "thinking" as const }, ...ts].slice(0, 6));
    fromBar.current = true;
    const { results, extra, picked } = await interpret(query).finally(() => { fromBar.current = false; });
    setTurns((ts) => ts.map((x) => x.id === id ? { ...x, results, picked, extra, status: "open" as const } : x));
  };

  // ---------- Aplicar ----------
  const toServer = (a: Step["action"]): CommandStep | null => {
    switch (a.type) {
      case "set_stage": return { type: "set_stage", contactId: a.prospectId, stage: a.stage };
      case "assign": return { type: "assign", contactId: a.prospectId, owner: a.owner };
      case "add_note": return { type: "add_note", contactId: a.prospectId, text: a.text };
      case "create_followup": return { type: "create_followup", contactId: a.prospectId, fecha: dateFor(a.dayOffset), hora: hhmm(a.minutes), task: a.task };
      case "move_appointment": return { type: "move_appointment", appointmentId: a.id, fecha: dateFor(a.toDayOffset), hora: hhmm(timeToMinutes(a.toTime) ?? 600) };
      case "cancel_appointment": return { type: "cancel_appointment", appointmentId: a.id };
      case "confirm_appointment": return { type: "confirm_appointment", appointmentId: a.id };
      case "create_appointment": return { type: "create_appointment", contactId: a.prospectId, fecha: dateFor(a.dayOffset), hora: hhmm(timeToMinutes(a.time) ?? 600), reason: a.kind === "demo" ? "Demostración" : a.kind };
      default: return null;
    }
  };
  const applyDemo = (chosen: Step[]) => setDemoRows((rows) => rows.map((c) => {
    let x = c;
    for (const { action: a } of chosen) {
      const iso = (day: number, min: number) => localToUtc(dateFor(day), hhmm(min))!.toISOString();
      if ("prospectId" in a && a.prospectId !== c.id) continue;
      if (a.type === "set_stage") x = { ...x, stage: a.stage as Contact["stage"] };
      else if (a.type === "assign") x = { ...x, assignee: a.owner };
      else if (a.type === "add_note") x = { ...x, notes: `${x.notes}\n\nNota del equipo: ${a.text}`.trim() };
      else if (a.type === "create_followup") x = { ...x, followUpAt: iso(a.dayOffset, a.minutes), notes: `${x.notes}\n\nRecordatorio: ${a.task}`.trim() };
      else if (a.type === "move_appointment") x = { ...x, followUpAt: iso(a.toDayOffset, timeToMinutes(a.toTime) ?? 600) };
      else if (a.type === "cancel_appointment") x = { ...x, stage: "Seguimiento", followUpAt: null, notes: `${x.notes}\n\nCita cancelada.`.trim() };
      else if (a.type === "confirm_appointment") x = { ...x, notes: `${x.notes}\n\nCita confirmada.`.trim() };
      else if (a.type === "create_appointment") x = { ...x, stage: "Cita agendada", followUpAt: iso(a.dayOffset, timeToMinutes(a.time) ?? 600) };
      else if (a.type === "send_message") x = { ...x, messages: [{ id: `cmd-${Date.now()}`, text: a.text, at: new Date().toISOString(), incoming: false, channel: "WhatsApp" }, ...x.messages] };
    }
    return x;
  }));

  // Hace los pasos aprobados, en orden. Los mensajes salen por el WhatsApp de la empresa (con sus reglas de 24 h y bajas).
  const execute = async (review: VoiceReview): Promise<VoiceOutcome> => {
    const chosen = review.results.flatMap((r, i) => r.kind === "plan" ? r.steps.filter((_, j) => review.picked[i][j]) : []);
    if (!chosen.length) return [];
    if (mode === "demo") { applyDemo(chosen); return chosen.map((s) => ({ ok: true, message: `${s.label} (demo: no se envió nada)` })); }
    const out: VoiceOutcome = new Array(chosen.length);
    const batch: { k: number; step: CommandStep }[] = [];
    for (const [k, s] of chosen.entries()) {
      if (s.action.type === "send_message") {
        const r = await sendCrmWhatsApp(s.action.prospectId, s.action.text);
        out[k] = { ok: r.ok, message: r.ok ? `${s.label} → enviado.` : `${s.label} → ${r.windowClosed ? "no se envió: pasaron más de 24 horas. Pídemelo otra vez y te enseño la plantilla antes de enviarla." : r.error ?? "no se pudo enviar"}` };
      } else if (s.action.type === "send_template") {
        const r = await sendCrmTemplate(s.action.prospectId);
        const pending = s.action.pending ?? "";
        const q = r.ok && pending ? await queueCrmWhatsApp(s.action.prospectId, pending) : null;
        out[k] = { ok: r.ok && (!q || q.ok), message: !r.ok ? `${s.label} → ${r.error ?? "no se pudo enviar"}`
          : q && !q.ok ? `Plantilla enviada, pero tu mensaje no quedó en espera: ${q.error}` : pending ? "Plantilla enviada. Tu mensaje quedó en espera y sale solo en cuanto el cliente conteste." : `${s.label} → plantilla enviada.` };
      } else { const step = toServer(s.action); if (step) batch.push({ k, step }); else out[k] = { ok: false, message: `${s.label} → no disponible.` }; }
    }
    if (batch.length) {
      const res = await runCommandSteps(batch.map((b) => b.step));
      batch.forEach((b, n) => { out[b.k] = res.error ? { ok: false, message: res.error } : { ok: res.results[n]?.ok ?? false, message: `${chosen[b.k].label} → ${res.results[n]?.message ?? ""}` }; });
    }
    router.refresh();
    return out;
  };
  // Lo que las reglas entienden se resuelve aquí mismo (gratis). Lo demás, y las preguntas de criterio, van a la IA.
  const byId = new Map(contacts.map((k) => [k.id, k]));
  // Historial de la conversación con Axira (barra y voz comparten el mismo): así entiende «ese», «no, los otros», las correcciones…
  const chat = useRef<ChatTurn[]>([]);
  // La conversación con Axira (y su última lista) se guarda en ESTE equipo por 12 horas (lo mismo que dura la sesión del PIN):
  // si se cierra la ventana o se recarga el CRM, Axira sigue sabiendo qué estaban haciendo y a quién le preparó mensajes.
  const STORE = `axira-chat-${mode}`;
  const listRef = useRef(list);
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify({ at: Date.now(), chat: chat.current, list: listRef.current })); } catch { /* sin almacenamiento */ } };
  const remember = (role: ChatTurn["role"], text: string) => { if (text) { chat.current = [...chat.current, { role, text: text.slice(0, 1500) }].slice(-16); save(); } };
  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(STORE) ?? "null");
      if (!d || Date.now() - Number(d.at) > 12 * 3600_000) { localStorage.removeItem(STORE); return; }
      if (Array.isArray(d.chat)) chat.current = d.chat.slice(-16);
      if (d.list?.contacts?.length) setList(d.list);
    } catch { /* sin almacenamiento */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { listRef.current = list; save(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [list]);
  const snapshot = (): CommandSnapshot => {
    const c = context(); const p = localParts(new Date());
    return { today: localDateString(new Date()), todayDow: p.dow, nowMinutes: p.min,
      prospects: c.prospects.map((x) => { const k = byId.get(x.id); return { id: x.id, name: x.name, stage: x.stage, owner: x.owner ?? null, notes: k?.notes ?? "", request: k?.request ?? "" }; }),
      appointments: upcoming.map((a) => ({ id: a.id, prospectId: a.prospectId, dayOffset: a.dayOffset, time: a.time, kind: a.kind, confirmed: a.confirmed })),
      followups: (c.followups ?? []).map((f) => ({ prospectId: f.prospectId, dueInHours: f.dueInHours, task: f.task })),
      threads: (c.threads ?? []).map((t) => ({ prospectId: t.prospectId, lastFrom: t.lastFrom, lastText: t.lastText, unread: t.unread, hoursSinceClient: t.hoursSinceClient ?? null,
        // La conversación real (lo último 8, del más viejo al más nuevo): con esto la IA distingue un curioso de un comprador.
        recent: (byId.get(t.prospectId)?.messages ?? []).slice(0, 8).reverse().map((m) => ({ from: m.incoming ? "cliente" as const : "nosotros" as const, text: m.text, hoursAgo: Math.round((Date.now() - new Date(m.at).getTime()) / 3600_000) })) })) };
  };
  const interpret = async (text: string) => {
    const local = interpretCommand(text, context());
    const understood = local.some((r) => r.kind !== "unknown");
    // Solo las órdenes simples y exactas («pasa a Luis a Interesado») se resuelven sin IA. Todo lo demás, a la IA con el historial.
    if (understood && isSimpleCommand(text)) { remember("user", text); remember("axira", local.map((r) => r.title).join(". ")); return withTemplates(local); }
    const past = chat.current;
    const ai = await askAxiraCommand(text, snapshot(), past).catch(() => ({ ok: false as const, error: "No se pudo conectar con la IA." }));
    remember("user", text);
    if (ai.ok) {
      const res = ai.results as CmdResult[];
      // Si la persona pidió abrir un contacto desde la barra de texto, se abre aquí; con la voz lo abre la ventana de Axira.
      const opening = res.find((r) => r.kind === "answer" && r.open);
      if (opening && opening.kind === "answer" && opening.open && fromBar.current && onOpenContact) onOpenContact(opening.open, opening.call);
      const withList = res.find((r) => r.kind === "answer" && r.contacts?.length);
      // Solo una lista de verdad (3 o más) reemplaza la de la página; 1 o 2 contactos se ven ahí mismo en la respuesta.
      if (withList && withList.kind === "answer" && withList.contacts && withList.contacts.length >= 3) setList({ title: withList.title, contacts: withList.contacts });
      remember("axira", res.map((r) => r.kind === "plan" ? `Propuse: ${r.steps.map((x) => x.label).join("; ")}`
        : [r.title, ...r.lines, ...(r.kind === "answer" && r.contacts ? r.contacts.map((x) => `${x.n}. ${x.name} (prioridad ${x.prioridad}): ${x.evidencia}`) : [])].join("\n")).join("\n"));
      return withTemplates(res);
    }
    if (understood) { remember("axira", local.map((r) => r.title).join(". ")); return withTemplates(local); }
    return review([{ kind: "unknown", title: ai.error, lines: [] }]);
  };


  const apply = async (turn: Turn) => {
    setTurns((ts) => ts.map((x) => x.id === turn.id ? { ...x, status: "working" } : x));
    let outcome: VoiceOutcome;
    try { outcome = await execute(turn); }
    catch { outcome = [{ ok: false, message: "No pudimos confirmar si se guardó. Revisa antes de intentar otra vez." }]; }
    setTurns((ts) => ts.map((x) => x.id === turn.id ? { ...x, status: "done", outcome } : x));
  };

  // ---------- Dictado (gratis, del navegador) ----------
  const toggleMic = () => {
    if (listening) { recRef.current?.stop(); return; }
    const W = window as unknown as Record<string, unknown>;
    const Rec = (W.SpeechRecognition ?? W.webkitSpeechRecognition) as (new () => {
      lang: string; interimResults: boolean; maxAlternatives: number; start: () => void; stop: () => void;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void;
    }) | undefined;
    if (!Rec) { setMicMsg("Este navegador no permite dictar; escríbelo."); return; }
    const rec = new Rec();
    rec.lang = "es-PR"; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = (e) => { const said = e.results[0]?.[0]?.transcript ?? ""; setText(said); ask(said); };
    rec.onend = () => setListening(false);
    rec.onerror = () => { setListening(false); setMicMsg("No pude oírte. Revisa el permiso del micrófono o escríbelo."); };
    recRef.current = rec; setMicMsg(""); setListening(true); rec.start();
  };

  const examples = ["¿A quién le damos seguimiento hoy?", "Organízame el día", "¿Qué me recomiendas?", "¿Qué citas tengo mañana?"];
  const today = localDateString(new Date());
  const demo = mode === "demo";
  const voice = <AxiraVoice lang="es" storeKey={`axira-voz-${mode}`} solo={solo} onOpenContact={onOpenContact} onViewList={showBar && !solo ? showList : undefined} interpret={interpret} execute={execute}
    access={demo ? { state: "trial", usable: true, daysLeft: 30, endsAt: null } : voiceAccess} demoAccess={demo}
    onFirstUse={demo ? undefined : startVoiceTrial}
    onRenew={demo ? async () => ({ error: "En el demo no se cobra. En el CRM del cliente este botón abre el pago seguro de Stripe." }) : startVoiceCheckout}
    examples={["¿a quién le damos seguimiento hoy?", "organízame el día"]}
    note={mode === "demo" ? "Demo: no se envía nada ni se guarda en el CRM." : "Los mensajes salen por el WhatsApp de la empresa, solo cuando dices «sí» o tocas Aprobar."} />;
  const alertSource = () => ({
    appointments: upcoming.filter((a) => a.dayOffset === 0).map((a) => ({ id: a.id, name: [...contacts.map((c) => ({ id: c.id, name: displayName(c) })), ...extraPeople].find((p) => p.id === a.prospectId)?.name ?? "un cliente", startsAt: a.startsAt, kind: a.kind })),
    unread: contacts.filter((c) => c.unread > 0).map((c) => ({ id: c.id, name: displayName(c), count: c.unread, lastAt: c.messages.find((m) => m.incoming)?.at ?? "" })),
    followups: contacts.filter((c) => c.followUpAt && !isClosed(c) && c.stage !== "Cita agendada").map((c) => ({ id: c.id, name: displayName(c), dueAt: c.followUpAt!, task: c.nextAction || "dar seguimiento" })),
  });
  const alerts = <AxiraAlerts live={!demo} source={alertSource} />;
  if (!showBar) return <>{voice}<AxiraAlerts live={!demo} source={alertSource} hidden /></>;
  return <><section className="crm-talk fx-card" aria-label="Habla con tu CRM">
    <div className="crm-talk-head"><h2>💬 Habla con tu CRM</h2><p>Escribe o dicta lo que necesitas. Si cambia algo, te enseño el plan y tú lo apruebas.</p></div>
    <form className="crm-talk-form" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={listening ? "Te escucho…" : "Ej.: pasa las citas de mañana al jueves"} aria-label="Habla con tu CRM" />
      <button type="button" className={listening ? "mic on" : "mic"} onClick={toggleMic} aria-pressed={listening} title="Dictar">{listening ? "⏺" : "🎤"}<span className="sr-only">Dictar</span></button>
      <button type="submit" className="go">Pedir</button>
    </form>
    {micMsg && <p className="crm-talk-warn">{micMsg}</p>}
    <div className="crm-talk-chips">{examples.map((e) => <button key={e} type="button" onClick={() => ask(e)}>{e}</button>)}</div>
    {turns.length > 0 && <ol className="crm-talk-turns">
      {turns.map((turn) => <li key={turn.id}>
        <p className="crm-talk-you"><strong>Tú:</strong> {turn.ask}</p>
        {turn.results.map((r, i) => <div key={i} className="crm-talk-result">
          <p className="crm-talk-title">{r.kind === "plan" && r.steps.length === 0 ? "No hay nada que pueda hacer desde aquí" : r.title}</p>
          {r.kind !== "plan" && r.lines.length > 0 && <ul>{r.lines.map((l, j) => <li key={j}>{r.kind === "unknown" && j > 0
            ? <button type="button" className="crm-talk-link" onClick={() => ask(l.replace(/^[«“]|[»”]$/g, ""))}>{l}</button> : <>• {l}</>}</li>)}</ul>}
          {r.kind === "answer" && r.contacts?.length ? (r.contacts.length >= 3 ? <button type="button" className="acl-view" onClick={showList}>Ver la lista ({r.contacts.length}) ↓</button>
            : <AxiraContactList contacts={r.contacts} onOpen={onOpenContact} />) : null}
          {r.kind === "plan" && <>
            <ul>{r.steps.map((s, j) => <li key={j}><label>
              <input type="checkbox" disabled={turn.status !== "open"} checked={turn.picked[i][j]}
                onChange={(e) => setTurns((ts) => ts.map((x) => x.id === turn.id ? { ...x, picked: x.picked.map((row, ri) => ri === i ? row.map((v, rj) => rj === j ? e.target.checked : v) : row) } : x))} />
              <span>{s.label}{s.contactsClient && <em className="crm-talk-client"> · le escribe al cliente</em>}</span></label></li>)}</ul>
            {[...r.warnings, ...turn.extra[i]].map((w, j) => <p key={j} className="crm-talk-warn">⚠ {w}</p>)}
            {turn.status === "open" && r.steps.length > 0 && <div className="crm-talk-actions">
              <button type="button" className="approve" disabled={!turn.picked.flat().some(Boolean)} onClick={() => apply(turn)}>✓ Aprobar {turn.picked.flat().filter(Boolean).length === 1 ? "1 cambio" : `${turn.picked.flat().filter(Boolean).length} cambios`}</button>
              <button type="button" onClick={() => setTurns((ts) => ts.map((x) => x.id === turn.id ? { ...x, status: "cancelled" } : x))}>Cancelar</button>
            </div>}
          </>}
        </div>)}
        {turn.status === "thinking" && <p className="crm-talk-muted">Axira está pensando…</p>}
        {turn.status === "working" && <p className="crm-talk-muted">Guardando…</p>}
        {turn.outcome && <ul className="crm-talk-outcome">{turn.outcome.map((o, k) => <li key={k} className={o.ok ? "ok" : "bad"}>{o.ok ? "✓" : "✗"} {o.message}</li>)}</ul>}
        {turn.status === "cancelled" && <p className="crm-talk-muted">Cancelado: no cambié nada.</p>}
      </li>)}
    </ol>}
    {alerts}
    <p className="crm-talk-foot">{mode === "demo" ? "Demo: los cambios se quedan en esta pantalla." : `Hoy: ${["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"][localParts(new Date()).dow]} ${today} · la agenda acepta citas de lunes a viernes, 9:00 a 5:00.`}</p>
  </section>
  {list && <section id="axira-lista" className="acl-page" data-fx-off aria-label="Lista de Axira">
    <div className="acl-page-head"><div><span>LISTA DE AXIRA · {list.contacts.length}</span><p>{list.title}</p></div>
      <button type="button" className="acl-page-close" onClick={() => setList(null)}>Quitar lista</button></div>
    <AxiraContactList contacts={list.contacts} onOpen={onOpenContact} />
  </section>}
  {voice}</>;
}

