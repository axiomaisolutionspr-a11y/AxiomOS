"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addAppointment, addBlock, markLinkSent, removeBlock, rescheduleAppointment, saveAppointmentNotes, setAppointmentStatus } from "./actions";

export type Appointment = {
  id: string; startsAt: string; endsAt: string; name: string; phone: string; email: string; company: string;
  reason: string; channel: string; status: string; linkSentAt: string | null; createdBy: string; notes?: string;
};
export type Block = { id: string; startsAt: string; endsAt: string; label: string };

/* ---------- Hora de Puerto Rico (UTC-4 todo el año) ---------- */
const OFFSET = -4 * 3600_000;
const pr = (ms: number) => new Date(ms + OFFSET); // leer con getUTC*
const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const DIAS_CORTOS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const pad = (n: number) => String(n).padStart(2, "0");
const dayStartMs = (ms: number) => { const d = pr(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - OFFSET; };
const ymd = (ms: number) => { const d = pr(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const hhmm = (ms: number) => { const d = pr(ms); return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
const time12 = (ms: number) => { const d = pr(ms); const h = d.getUTCHours(); return `${((h + 11) % 12) + 1}:${pad(d.getUTCMinutes())} ${h < 12 ? "a. m." : "p. m."}`; };
const dayLong = (ms: number) => { const d = pr(ms); return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`; };
const SLOT_MIN = 30, OPEN = 9 * 60, CLOSE = 17 * 60;

const STATUS: Record<string, { label: string; cls: string }> = {
  agendada: { label: "Agendada", cls: "blue" },
  confirmada: { label: "Confirmada", cls: "green" },
  completada: { label: "Completada", cls: "gray" },
  cancelada: { label: "Cancelada", cls: "red" },
  no_asistio: { label: "No asistió", cls: "amber" },
};
const CHANNEL: Record<string, string> = { whatsapp: "WhatsApp", web: "Página web", messenger: "Messenger", instagram: "Instagram", equipo: "Equipo" };
const active = (a: Appointment) => a.status === "agendada" || a.status === "confirmada";

function untilText(ms: number) {
  const min = Math.round(ms / 60000);
  if (min <= 0) return "ahora";
  if (min < 60) return `en ${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  if (h < 24) return `en ${h} h${m ? ` ${m} min` : ""}`;
  const d = Math.round(h / 24);
  return d === 1 ? "mañana" : `en ${d} días`;
}

/* ---------- Calendario del teléfono (.ics con alarmas de 1 h y 15 min) ---------- */
function icsFor(a: Appointment) {
  const f = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s: string) => s.replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n");
  const body = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AxiomAI//CRM Agenda//ES", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT", `UID:cita-${a.id}@axiomaisolutions.org`, `DTSTAMP:${f(new Date().toISOString())}`,
    `DTSTART:${f(a.startsAt)}`, `DTEND:${f(a.endsAt)}`,
    `SUMMARY:${esc(`${a.reason || "Demo"} · ${a.name}${a.company ? ` (${a.company})` : ""}`)}`,
    `DESCRIPTION:${esc(`Cliente: ${a.name}\nTeléfono: ${a.phone || "—"}\nCorreo: ${a.email || "—"}\nAgendada por ${a.createdBy === "axira" ? "Axira" : "el equipo"} (${CHANNEL[a.channel] || a.channel}).\nRecuerda enviarle el enlace del demo.`)}`,
    "BEGIN:VALARM", "TRIGGER:-PT60M", "ACTION:DISPLAY", "DESCRIPTION:Cita en 1 hora", "END:VALARM",
    "BEGIN:VALARM", "TRIGGER:-PT15M", "ACTION:DISPLAY", "DESCRIPTION:Cita en 15 minutos", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([body], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = `cita-${ymd(new Date(a.startsAt).getTime())}-${a.name.replace(/\W+/g, "-")}.ics`;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------- Sonido de aviso (sin archivos) ---------- */
function chime() {
  try {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new C();
    [880, 1175, 1568].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f; o.type = "sine";
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.5);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + i * 0.18); o.stop(ctx.currentTime + i * 0.18 + 0.55);
    });
    setTimeout(() => ctx.close(), 1500);
  } catch { /* sin sonido */ }
}

const waLink = (phone: string) => `https://wa.me/${phone.replace(/\D/g, "").replace(/^(\d{10})$/, "1$1")}`;

type View = "hoy" | "semana" | "mes" | "proximas" | "pasadas";
type Act = (fn: () => Promise<{ ok: boolean; error?: string }>, okText?: string) => void;

function Card({ a, now, pending, act }: { a: Appointment; now: number; pending: boolean; act: Act }) {
  const [panel, setPanel] = useState<"" | "mover" | "notas">("");
  const s = new Date(a.startsAt).getTime();
  const st = STATUS[a.status] || { label: a.status, cls: "gray" };
  const soon = active(a) && s - now < 60 * 60000 && s - now > -30 * 60000;
  return (
    <article className={`ap ${st.cls} ${soon ? "soon" : ""}`}>
      <div className="ap-time"><strong>{time12(s)}</strong><span>{active(a) ? untilText(s - now) : st.label}</span></div>
      <div className="ap-body">
        <div className="ap-title"><strong>{a.name}</strong>{a.company && <em>{a.company}</em>}<span className={`chip ${st.cls}`}>{st.label}</span></div>
        <p>{a.reason || "Demo"}</p>
        <p className="ap-meta">{[a.phone, a.email].filter(Boolean).join(" · ") || "Sin contacto"}</p>
        <p className="ap-meta">{a.createdBy === "axira" ? "🤖 Agendada por Axira" : "👤 Agendada por el equipo"} · {CHANNEL[a.channel] || a.channel} · {a.linkSentAt ? <b className="ok">✓ Enlace enviado</b> : <b className="warn">⚠ Falta enviar el enlace</b>}</p>
        <div className="ap-actions">
          {a.phone && <a className="btn wa" href={waLink(a.phone)} target="_blank" rel="noreferrer">💬 WhatsApp</a>}
          {active(a) && !a.linkSentAt && <button className="btn" disabled={pending} onClick={() => act(() => markLinkSent(a.id), "Marcado: enlace enviado.")}>🔗 Ya envié el enlace</button>}
          {a.status === "agendada" && <button className="btn" disabled={pending} onClick={() => act(() => setAppointmentStatus(a.id, "confirmada"), "Cita confirmada.")}>✔ Confirmar</button>}
          {active(a) && <button className="btn" onClick={() => icsFor(a)}>⏰ Alarma en mi calendario</button>}
          {active(a) && s < now + 30 * 60000 && <button className="btn" disabled={pending} onClick={() => act(() => setAppointmentStatus(a.id, "completada"), "Cita completada.")}>🏁 Completada</button>}
          {active(a) && s < now && <button className="btn" disabled={pending} onClick={() => act(() => setAppointmentStatus(a.id, "no_asistio"), "Marcada: no asistió.")}>🚫 No asistió</button>}
          {active(a) && <button className="btn" onClick={() => setPanel(panel === "mover" ? "" : "mover")}>📆 Cambiar fecha</button>}
          <button className="btn" onClick={() => setPanel(panel === "notas" ? "" : "notas")}>📝 {a.notes ? "Ver notas" : "Notas"}</button>
          {active(a) && <button className="btn danger" disabled={pending} onClick={() => { if (confirm(`¿Cancelar la cita de ${a.name}? El horario queda libre otra vez.`)) act(() => setAppointmentStatus(a.id, "cancelada"), "Cita cancelada; el horario quedó libre."); }}>✖ Cancelar</button>}
        </div>
        {a.notes && panel !== "notas" && <p className="ap-notes">📝 {a.notes}</p>}
        {panel === "mover" && (
          <form className="inline" action={(fd) => { act(() => rescheduleAppointment(a.id, String(fd.get("fecha")), String(fd.get("hora"))), "Cita movida. Avísale al cliente el nuevo horario."); setPanel(""); }}>
            <label>Nueva fecha<input type="date" name="fecha" required defaultValue={ymd(s)} /></label>
            <label>Hora<input type="time" name="hora" step={1800} min="09:00" max="16:30" required defaultValue={hhmm(s)} /></label>
            <button className="btn primary" disabled={pending}>Guardar cambio</button>
          </form>
        )}
        {panel === "notas" && (
          <form className="inline" action={(fd) => { act(() => saveAppointmentNotes(a.id, String(fd.get("notas") || "")), "Notas guardadas."); setPanel(""); }}>
            <label className="grow">Notas para la cita (qué preparar, qué le interesa)<textarea name="notas" rows={3} maxLength={2000} defaultValue={a.notes || ""} /></label>
            <button className="btn primary" disabled={pending}>Guardar notas</button>
          </form>
        )}
      </div>
    </article>
  );
}

function SlotRow({ m, days, bySlot, blocks, now, onFree, onOpen }: { m: number; days: number[]; bySlot: Map<string, Appointment>; blocks: Block[]; now: number; onFree: (f: string, h: string) => void; onOpen: () => void }) {
  const h = `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  const label = `${((Math.floor(m / 60) + 11) % 12) + 1}:${pad(m % 60)}`;
  return (
    <>
      <div className="rowhead">{label}</div>
      {days.map((d) => {
        const f = ymd(d);
        const a = bySlot.get(`${f} ${h}`);
        const slotMs = d + m * 60000;
        if (a) return <button key={f} className={`cell busy ${a.status}`} onClick={onOpen} title={`${a.name} · ${a.reason}`}><b>{a.name.split(" ")[0]}</b><span>{a.company || a.reason}</span></button>;
        const blk = blocks.find((b) => slotMs < new Date(b.endsAt).getTime() && new Date(b.startsAt).getTime() < slotMs + SLOT_MIN * 60000);
        if (blk) return <div key={f} className="cell blocked" title={blk.label}>{blk.label}</div>;
        if (slotMs < now + 2 * 3600_000) return <div key={f} className="cell past" />;
        return <button key={f} className="cell free" onClick={() => onFree(f, h)} aria-label={`Agendar ${f} ${h}`}>+</button>;
      })}
    </>
  );
}

export default function AgendaBoard({ items: allItems, blocks = [], error, feedUrl = "" }: { items: Appointment[]; blocks?: Block[]; error: string; feedUrl?: string }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const items = useMemo(() => !q ? allItems : allItems.filter((a) => [a.name, a.company, a.phone, a.email, a.reason, a.notes || ""].join(" ").toLowerCase().includes(q) || a.phone.replace(/\D/g, "").includes(q.replace(/\D/g, "") || "~")), [allItems, q]);
  const [monthOffset, setMonthOffset] = useState(0);
  const [tools, setTools] = useState<"" | "bloquear" | "conectar">("");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [toast, setToast] = useState("");
  const [view, setView] = useState<View>("hoy");
  const [now, setNow] = useState(() => Date.now());
  const [weekOffset, setWeekOffset] = useState(0);
  const [alerts, setAlerts] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [prefill, setPrefill] = useState<{ fecha: string; hora: string } | null>(null);
  const [banner, setBanner] = useState("");
  const knownIds = useRef<Set<string> | null>(null);
  const fired = useRef<Set<string>>(new Set());

  useEffect(() => {
    let on = false;
    try { on = localStorage.getItem("agenda-avisos") === "1"; } catch { /* ignore */ }
    const id = setTimeout(() => setAlerts(on), 0);
    return () => clearTimeout(id);
  }, []);

  const notify = useCallback((title: string, body: string) => {
    setBanner(`${title} — ${body}`);
    chime();
    try { if ("Notification" in window && Notification.permission === "granted") new Notification(title, { body, icon: "/app-icons/icon-192.png", tag: title + body }); } catch { /* ignore */ }
  }, []);

  // Reloj, alarmas (1 h, 15 min y a la hora) y recarga de la agenda cada minuto.
  useEffect(() => {
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (!alerts) return;
      for (const a of items) {
        if (!active(a)) continue;
        const left = new Date(a.startsAt).getTime() - t;
        for (const [mark, label] of [[60, "en 1 hora"], [15, "en 15 minutos"], [0, "ahora"]] as const) {
          const key = `${a.id}:${mark}`;
          if (left <= mark * 60000 && left > (mark - 2) * 60000 && !fired.current.has(key)) {
            fired.current.add(key);
            notify(`📅 Cita ${label}`, `${time12(new Date(a.startsAt).getTime())} · ${a.name}${a.company ? ` (${a.company})` : ""}`);
          }
        }
      }
    };
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 20_000);
    const refresh = setInterval(() => router.refresh(), 60_000);
    return () => { clearTimeout(first); clearInterval(id); clearInterval(refresh); };
  }, [items, alerts, notify, router]);

  // ¿Llegaron citas nuevas (por ejemplo, agendadas por Axira)?
  useEffect(() => {
    const ids = new Set(items.map((a) => a.id));
    const prev = knownIds.current;
    knownIds.current = ids;
    if (!prev) return;
    const fresh = items.filter((a) => !prev.has(a.id) && active(a));
    if (!fresh.length) return;
    const id = setTimeout(() => {
      for (const a of fresh) {
        const by = a.createdBy === "axira" ? "Axira agendó" : "Nueva cita";
        const when = `${dayLong(new Date(a.startsAt).getTime())}, ${time12(new Date(a.startsAt).getTime())}`;
        if (alerts) notify(`🆕 ${by} una cita`, `${when} · ${a.name}`);
        else setBanner(`🆕 ${by}: ${a.name} — ${when}`);
      }
    }, 0);
    return () => clearTimeout(id);
  }, [items, alerts, notify]);

  const toggleAlerts = async () => {
    const next = !alerts;
    if (next && "Notification" in window && Notification.permission === "default") {
      try { await Notification.requestPermission(); } catch { /* ignore */ }
    }
    if (next) chime();
    setAlerts(next);
    try { localStorage.setItem("agenda-avisos", next ? "1" : "0"); } catch { /* ignore */ }
    setToast(next ? "Avisos activados: suena 1 hora y 15 minutos antes de cada cita y cuando llega una cita nueva (con esta página abierta)." : "Avisos apagados.");
  };

  const act: Act = (fn, okText = "Listo.") =>
    start(async () => { const r = await fn(); setToast(r.ok ? okText : r.error || "No se pudo guardar."); if (r.ok) router.refresh(); });

  const todayStart = dayStartMs(now);
  const upcoming = useMemo(() => items.filter((a) => active(a) && new Date(a.endsAt).getTime() >= now).sort((a, b) => a.startsAt.localeCompare(b.startsAt)), [items, now]);
  const today = upcoming.filter((a) => new Date(a.startsAt).getTime() < todayStart + 86_400_000);
  const next = upcoming[0];
  const pendingLinks = upcoming.filter((a) => !a.linkSentAt).length;
  const past = items.filter((a) => !active(a) || new Date(a.endsAt).getTime() < now).sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  const done = past.filter((a) => a.status === "completada").length, noShow = past.filter((a) => a.status === "no_asistio").length, cancelled = past.filter((a) => a.status === "cancelada").length;
  const attendance = done + noShow ? Math.round((done / (done + noShow)) * 100) : null;
  const monthDays = useMemo(() => {
    const t = pr(todayStart);
    const first = Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + monthOffset, 1) - OFFSET;
    const startDow = (pr(first).getUTCDay() + 6) % 7; // lunes = 0
    const gridStart = first - startDow * 86_400_000;
    return { first, days: Array.from({ length: 42 }, (_, i) => gridStart + i * 86_400_000) };
  }, [todayStart, monthOffset]);
  const countByDay = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const a of items) if (active(a)) { const k = ymd(new Date(a.startsAt).getTime()); map.set(k, [...(map.get(k) || []), a]); }
    return map;
  }, [items]);

  const openForm = (fecha = "", hora = "") => {
    setPrefill(fecha ? { fecha, hora } : null); setFormOpen(true);
    setTimeout(() => document.getElementById("agenda-form")?.scrollIntoView({ behavior: "smooth" }), 50);
  };

  const weekDays = useMemo(() => {
    const dow = pr(todayStart).getUTCDay();
    const monday = todayStart - ((dow + 6) % 7) * 86_400_000 + weekOffset * 7 * 86_400_000;
    return [0, 1, 2, 3, 4].map((i) => monday + i * 86_400_000);
  }, [todayStart, weekOffset]);
  const slots = useMemo(() => { const out: number[] = []; for (let m = OPEN; m < CLOSE; m += SLOT_MIN) out.push(m); return out; }, []);
  const bySlot = useMemo(() => {
    const map = new Map<string, Appointment>();
    for (const a of items) if (active(a)) map.set(`${ymd(new Date(a.startsAt).getTime())} ${hhmm(new Date(a.startsAt).getTime())}`, a);
    return map;
  }, [items]);

  return (
    <main className="ag">
      <style>{CSS}</style>
      <header className="ag-head">
        <div>
          <Link prefetch={false} href="/prospectos/simple" className="back">← Volver al CRM</Link>
          <h1>Agenda de citas</h1>
          <p className="sub">{dayLong(now)} · {time12(now)} (hora de Puerto Rico)</p>
        </div>
        <div className="head-actions">
          <button className={`btn big ${alerts ? "on" : ""}`} onClick={toggleAlerts}>{alerts ? "🔔 Avisos activados" : "🔕 Activar avisos"}</button>
          <button className="btn big primary" onClick={() => openForm()}>＋ Nueva cita</button>
        </div>
      </header>
      <div className="toolsbar">
        <input className="search" type="search" placeholder="🔎 Buscar por nombre, negocio o teléfono" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className={`btn ${tools === "bloquear" ? "on" : ""}`} onClick={() => setTools(tools === "bloquear" ? "" : "bloquear")}>⛔ Bloquear horario</button>
        {feedUrl && <button className={`btn ${tools === "conectar" ? "on" : ""}`} onClick={() => setTools(tools === "conectar" ? "" : "conectar")}>📲 Conectar con mi calendario</button>}
      </div>
      {tools === "bloquear" && (
        <section className="formbox">
          <h2>Bloquear horario</h2>
          <p className="hint">Para almuerzo, vacaciones, días feriados o reuniones internas. Axira no ofrecerá esos horarios a los clientes.</p>
          <form action={(fd) => act(() => addBlock(fd), "Horario bloqueado.")}>
            <label>Desde el día<input type="date" name="fecha" required /></label>
            <label>Hasta el día<input type="date" name="fechaFin" /></label>
            <label>Desde la hora<input type="time" name="desde" defaultValue="12:00" /></label>
            <label>Hasta la hora<input type="time" name="hasta" defaultValue="13:00" /></label>
            <label className="chk"><input type="checkbox" name="todoDia" /> Todo el día</label>
            <label>Motivo<input name="label" defaultValue="Almuerzo" maxLength={80} /></label>
            <div className="wide row"><button className="btn big primary" disabled={pending}>Bloquear</button></div>
          </form>
          {blocks.length > 0 && <ul className="blocks">{blocks.map((b) => (
            <li key={b.id}><span>⛔ <b>{b.label}</b> · {dayLong(new Date(b.startsAt).getTime())} {time12(new Date(b.startsAt).getTime())} → {ymd(new Date(b.endsAt).getTime()) === ymd(new Date(b.startsAt).getTime()) ? time12(new Date(b.endsAt).getTime()) : `${dayLong(new Date(b.endsAt).getTime())} ${time12(new Date(b.endsAt).getTime())}`}</span>
              <button className="btn danger" disabled={pending} onClick={() => act(() => removeBlock(b.id), "Bloqueo quitado.")}>Quitar</button></li>))}</ul>}
        </section>
      )}
      {tools === "conectar" && feedUrl && (
        <section className="formbox">
          <h2>Ver las citas en el calendario de tu teléfono</h2>
          <p className="hint">Tu calendario se actualiza solo con cada cita nueva, con alarmas 1 hora y 15 minutos antes. Esta dirección es privada: no la compartas.</p>
          <div className="row"><input className="feed" readOnly value={feedUrl} onFocus={(e) => e.currentTarget.select()} />
            <button className="btn primary" onClick={() => { navigator.clipboard?.writeText(feedUrl).then(() => setToast("Dirección copiada.")).catch(() => setToast("Mantén presionada la dirección para copiarla.")); }}>Copiar</button>
            <a className="btn" href={feedUrl.replace(/^https:/, "webcal:")}>Abrir en iPhone / Mac</a></div>
          <ol className="steps">
            <li><b>iPhone:</b> toca “Abrir en iPhone / Mac” y luego “Suscribirse”.</li>
            <li><b>Google Calendar (Android o computadora):</b> en calendar.google.com ve a “Otros calendarios” → “+” → “Desde URL”, pega la dirección y toca “Agregar calendario”.</li>
            <li><b>Outlook:</b> “Agregar calendario” → “Suscribirse desde la web” y pega la dirección.</li>
          </ol>
        </section>
      )}

      {error && <p className="err">{error}</p>}
      {banner && <div className="banner" role="alert"><span>{banner}</span><button onClick={() => setBanner("")} aria-label="Cerrar aviso">✕</button></div>}
      {toast && <div className="toast" role="status" onClick={() => setToast("")}>{toast}</div>}

      <section className="stats">
        <div><b>{today.length}</b><span>citas hoy</span></div>
        <div><b>{upcoming.length}</b><span>próximas</span></div>
        <div className={pendingLinks ? "alert" : ""}><b>{pendingLinks}</b><span>sin enlace enviado</span></div>
        <div><b>{items.filter((a) => a.createdBy === "axira").length}</b><span>agendadas por Axira</span></div>
      </section>

      {next && (
        <section className={`next ${new Date(next.startsAt).getTime() - now < 3600_000 ? "urgent" : ""}`}>
          <span className="label">PRÓXIMA CITA · {untilText(new Date(next.startsAt).getTime() - now).toUpperCase()}</span>
          <h2>{dayLong(new Date(next.startsAt).getTime())}, {time12(new Date(next.startsAt).getTime())}</h2>
          <p className="who">{next.name}{next.company ? ` · ${next.company}` : ""} — {next.reason || "Demo"}</p>
          <div className="ap-actions">
            {next.phone && <a className="btn wa" href={waLink(next.phone)} target="_blank" rel="noreferrer">💬 Escribir por WhatsApp</a>}
            {!next.linkSentAt && <button className="btn" disabled={pending} onClick={() => act(() => markLinkSent(next.id), "Marcado: enlace enviado.")}>🔗 Ya envié el enlace</button>}
            <button className="btn" onClick={() => icsFor(next)}>⏰ Alarma en mi calendario</button>
          </div>
        </section>
      )}

      <nav className="tabs" role="tablist">
        {([["hoy", `Hoy (${today.length})`], ["semana", "Semana"], ["mes", "Mes"], ["proximas", `Próximas (${upcoming.length})`], ["pasadas", "Historial"]] as [View, string][]).map(([v, l]) => (
          <button key={v} role="tab" aria-selected={view === v} className={view === v ? "active" : ""} onClick={() => setView(v)}>{l}</button>
        ))}
      </nav>

      {view === "hoy" && (today.length ? today.map((a) => <Card key={a.id} a={a} now={now} pending={pending} act={act} />) : <p className="empty">No hay citas para hoy.</p>)}

      {view === "proximas" && (upcoming.length ? (() => {
        const groups = new Map<string, Appointment[]>();
        for (const a of upcoming) { const k = dayLong(new Date(a.startsAt).getTime()); groups.set(k, [...(groups.get(k) || []), a]); }
        return [...groups.entries()].map(([k, list]) => <section key={k}><h3 className="day">{k}</h3>{list.map((a) => <Card key={a.id} a={a} now={now} pending={pending} act={act} />)}</section>);
      })() : <p className="empty">No hay citas próximas.</p>)}

      {view === "pasadas" && past.length > 0 && <section className="stats small"><div><b>{attendance === null ? "—" : `${attendance}%`}</b><span>asistencia</span></div><div><b>{done}</b><span>completadas</span></div><div><b>{noShow}</b><span>no asistieron</span></div><div><b>{cancelled}</b><span>canceladas</span></div></section>}
      {view === "mes" && (
        <section className="month">
          <div className="week-nav">
            <button className="btn" onClick={() => setMonthOffset((x) => x - 1)}>← Anterior</button>
            <strong style={{ textTransform: "capitalize" }}>{MESES[pr(monthDays.first).getUTCMonth()]} {pr(monthDays.first).getUTCFullYear()}</strong>
            <button className="btn" onClick={() => setMonthOffset((x) => x + 1)}>Siguiente →</button>
          </div>
          <div className="mgrid">
            {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => <div key={d} className="mhead">{d}</div>)}
            {monthDays.days.map((d) => {
              const k = ymd(d), list = countByDay.get(k) || [];
              const inMonth = pr(d).getUTCMonth() === pr(monthDays.first).getUTCMonth();
              const blocked = blocks.some((b) => new Date(b.startsAt).getTime() < d + 86_400_000 && new Date(b.endsAt).getTime() > d);
              return (
                <button key={d} className={`mday ${inMonth ? "" : "out"} ${d === todayStart ? "today" : ""}`} onClick={() => { setWeekOffset(Math.round((d - todayStart) / (7 * 86_400_000) + ((pr(todayStart).getUTCDay() + 6) % 7) / 7 - ((pr(d).getUTCDay() + 6) % 7) / 7)); setView("semana"); }}>
                  <span className="num">{pr(d).getUTCDate()}</span>
                  {list.slice(0, 3).map((a) => <span key={a.id} className={`dot ${a.status}`}>{time12(new Date(a.startsAt).getTime()).replace(/\s*([ap])\.\s*m\./, "$1")} {a.name.split(" ")[0]}</span>)}
                  {list.length > 3 && <span className="more">+{list.length - 3} más</span>}
                  {blocked && <span className="blk">⛔</span>}
                </button>
              );
            })}
          </div>
          <p className="hint">Toca un día para verlo en la semana.</p>
        </section>
      )}

      {view === "pasadas" && (past.length ? (() => {
        const groups = new Map<string, Appointment[]>();
        for (const a of past.slice(0, 60)) { const k = dayLong(new Date(a.startsAt).getTime()); groups.set(k, [...(groups.get(k) || []), a]); }
        return [...groups.entries()].map(([k, list]) => <section key={k}><h3 className="day">{k}</h3>{list.map((a) => <Card key={a.id} a={a} now={now} pending={pending} act={act} />)}</section>);
      })() : <p className="empty">Todavía no hay historial.</p>)}

      {view === "semana" && (
        <section className="week">
          <div className="week-nav">
            <button className="btn" onClick={() => setWeekOffset((w) => w - 1)}>← Anterior</button>
            <strong>{pr(weekDays[0]).getUTCDate()} – {pr(weekDays[4]).getUTCDate()} de {MESES[pr(weekDays[4]).getUTCMonth()]}</strong>
            <button className="btn" onClick={() => setWeekOffset((w) => w + 1)}>Siguiente →</button>
          </div>
          <p className="hint">Toca un espacio libre (+) para agendar ahí.</p>
          <div className="grid" style={{ gridTemplateColumns: "56px repeat(5, minmax(96px, 1fr))" }}>
            <div />
            {weekDays.map((d) => <div key={d} className={`colhead ${d === todayStart ? "today" : ""}`}>{DIAS_CORTOS[pr(d).getUTCDay()]} {pr(d).getUTCDate()}</div>)}
            {slots.map((m) => <SlotRow key={m} m={m} days={weekDays} bySlot={bySlot} blocks={blocks} now={now} onFree={(f, h) => openForm(f, h)} onOpen={() => setView("proximas")} />)}
          </div>
        </section>
      )}

      {formOpen && (
        <section id="agenda-form" className="formbox">
          <h2>Nueva cita</h2>
          <p className="hint">Lunes a viernes, 9:00 a. m. – 5:00 p. m., cada 30 minutos. Si el horario está ocupado te digo cuáles están libres.</p>
          <form key={prefill ? `${prefill.fecha}${prefill.hora}` : "new"} action={(fd) => act(() => addAppointment(fd), "Cita agendada.")}>
            <label>Fecha<input type="date" name="fecha" required defaultValue={prefill?.fecha} /></label>
            <label>Hora<input type="time" name="hora" step={1800} min="09:00" max="16:30" required defaultValue={prefill?.hora} /></label>
            <label>Nombre del cliente<input name="nombre" required maxLength={120} /></label>
            <label>Teléfono / WhatsApp<input name="telefono" inputMode="tel" maxLength={40} /></label>
            <label>Correo<input name="correo" type="email" maxLength={160} /></label>
            <label>Negocio<input name="empresa" maxLength={160} /></label>
            <label className="wide">Motivo<input name="motivo" defaultValue="Demo del CRM" maxLength={400} /></label>
            <div className="wide row"><button className="btn big primary" disabled={pending}>{pending ? "Guardando…" : "Agendar cita"}</button><button type="button" className="btn big" onClick={() => setFormOpen(false)}>Cerrar</button></div>
          </form>
        </section>
      )}

      <footer className="foot">Axira consulta esta misma agenda: cuando un cliente pide un demo le dice si hay espacio y, si no, le ofrece los horarios libres más cercanos. Los avisos suenan con esta página abierta; para que el teléfono te avise aunque la cierres, usa “⏰ Alarma en mi calendario”. También te llega un correo cuando Axira agenda una cita.</footer>
    </main>
  );
}

const CSS = `
.ag{min-height:100vh;background:linear-gradient(180deg,#061024,#081530 40%,#060d1f);color:#f2f6fd;font:17px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:20px 18px 60px;max-width:1040px;margin:0 auto}
.ag *{box-sizing:border-box}
.ag-head{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:16px}
.ag .back{color:#8fd6ff;text-decoration:none;font-size:15px}.ag h1{font-size:32px;margin:6px 0 2px;letter-spacing:-.5px}.ag .sub{color:#c8d6ec;margin:0;font-size:16px}
.head-actions{display:flex;gap:10px;flex-wrap:wrap}
.ag .btn{display:inline-flex;align-items:center;gap:6px;background:#15254a;color:#fff;border:1px solid #31508f;border-radius:12px;padding:9px 14px;font-size:15px;font-weight:600;cursor:pointer;text-decoration:none;min-height:42px}
.ag .btn:hover{background:#1c3164}.ag .btn:disabled{opacity:.55;cursor:default}
.ag .btn.big{font-size:16px;padding:12px 18px;min-height:50px}.ag .btn.primary{background:linear-gradient(135deg,#2f80ff,#4fc3ff);border-color:transparent;color:#04122b}
.ag .btn.on{background:#0f5132;border-color:#22a35a}.ag .btn.wa{background:#0f5132;border-color:#22a35a}.ag .btn.danger{background:#4b1420;border-color:#9b2c40}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:10px 0 16px}
.stats div{background:#0e1b38;border:1px solid #24396b;border-radius:16px;padding:14px;text-align:center}.stats b{display:block;font-size:30px;line-height:1.1}.stats span{color:#c8d6ec;font-size:14px}
.stats .alert{border-color:#c98a1a;background:#2a1f08}.stats .alert b{color:#ffcf6b}
@media(max-width:640px){.stats{grid-template-columns:repeat(2,1fr)}.ag h1{font-size:27px}.head-actions{width:100%}.head-actions .btn{flex:1;justify-content:center}}
.next{background:linear-gradient(135deg,#123a7a,#0d2650);border:1px solid #3f78d8;border-radius:20px;padding:18px 20px;margin-bottom:18px;box-shadow:0 10px 30px #0006}
.next.urgent{background:linear-gradient(135deg,#7a4a08,#4a2a06);border-color:#ffb547;animation:agpulse 2s infinite}
@keyframes agpulse{50%{box-shadow:0 0 0 6px #ffb54733}}
.next .label{font-size:13px;letter-spacing:1.5px;font-weight:700;color:#bfe3ff}.next h2{font-size:26px;margin:4px 0}.next .who{font-size:18px;margin:0 0 12px;color:#fff}
.tabs{display:flex;gap:8px;margin:8px 0 14px;overflow-x:auto}
.tabs button{background:#0e1b38;color:#dce7f7;border:1px solid #24396b;border-radius:12px;padding:10px 16px;font-size:16px;font-weight:600;white-space:nowrap;cursor:pointer}
.tabs button.active{background:#2f80ff;border-color:#2f80ff;color:#fff}
.ap{display:grid;grid-template-columns:120px 1fr;gap:14px;background:#0e1b38;border:1px solid #24396b;border-left:6px solid #2f80ff;border-radius:16px;padding:14px 16px;margin:10px 0}
.ap.green{border-left-color:#22c55e}.ap.gray{border-left-color:#6b7a94;opacity:.75}.ap.red{border-left-color:#ef4444;opacity:.7}.ap.amber{border-left-color:#f59e0b;opacity:.8}
.ap.soon{border-color:#ffb547;box-shadow:0 0 0 2px #ffb54755}
@media(max-width:640px){.ap{grid-template-columns:1fr}}
.ap-time strong{display:block;font-size:22px}.ap-time span{color:#9fd3ff;font-size:14px;font-weight:600}
.ap-title{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.ap-title strong{font-size:19px}.ap-title em{color:#c8d6ec;font-style:normal}
.ap p{margin:4px 0;color:#e6eefb}.ap .ap-meta{color:#b9c8df;font-size:15px}.ok{color:#5ee08f}.warn{color:#ffcf6b}
.chip{font-size:13px;font-weight:700;border-radius:20px;padding:2px 10px}.chip.blue{background:#1d3f7d;color:#cfe4ff}.chip.green{background:#14532d;color:#b7f5cd}.chip.gray{background:#2c3446;color:#d0d7e2}.chip.red{background:#5a1824;color:#ffc9d1}.chip.amber{background:#5a3d0a;color:#ffe2a8}
.ap-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.day{font-size:18px;color:#9fd3ff;margin:20px 0 4px;border-bottom:1px solid #24396b;padding-bottom:4px}
.empty{background:#0e1b38;border:1px dashed #31508f;border-radius:16px;padding:26px;text-align:center;color:#dce7f7;font-size:18px}
.week-nav{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}.hint{color:#b9c8df;font-size:15px}
.grid{display:grid;gap:4px;overflow-x:auto}
.colhead{text-align:center;font-weight:700;padding:8px 4px;background:#0e1b38;border-radius:10px;font-size:15px}.colhead.today{background:#2f80ff}
.rowhead{font-size:13px;color:#b9c8df;text-align:right;padding:10px 4px 0 0}
.cell{min-height:44px;border-radius:10px;border:1px solid #24396b;font-size:14px}
.cell.free{background:#0b1730;color:#4f7bc4;font-size:20px;cursor:pointer}.cell.free:hover{background:#123063;color:#fff}
.cell.past{background:#080f20;border-color:#121d36}
.cell.busy{background:#1d3f7d;color:#fff;text-align:left;padding:4px 8px;cursor:pointer;display:flex;flex-direction:column;overflow:hidden}
.cell.busy.confirmada{background:#14532d}.cell.busy b{font-size:14px}.cell.busy span{font-size:12px;color:#d6e4f7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.formbox{background:#0e1b38;border:1px solid #31508f;border-radius:18px;padding:18px;margin-top:18px}.formbox h2{margin:0 0 4px}
.formbox form{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px;margin-top:10px}
.formbox label{display:flex;flex-direction:column;gap:4px;font-size:15px;color:#dce7f7;font-weight:600}.formbox .wide{grid-column:1/-1}.formbox .row{display:flex;gap:10px;flex-wrap:wrap}
.formbox input{background:#081226;color:#fff;border:1px solid #31508f;border-radius:10px;padding:11px;font-size:16px}
.banner{display:flex;justify-content:space-between;gap:10px;align-items:center;background:#7a4a08;border:1px solid #ffb547;color:#fff;border-radius:14px;padding:12px 16px;margin:8px 0;font-weight:600}
.banner button{background:none;border:0;color:#fff;font-size:20px;cursor:pointer}
.toast{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);background:#0f5132;border:1px solid #22a35a;color:#fff;padding:12px 18px;border-radius:14px;z-index:50;max-width:92vw;box-shadow:0 8px 24px #0008;cursor:pointer}
.err{background:#4b1420;border:1px solid #9b2c40;border-radius:12px;padding:12px}
.toolsbar{display:flex;gap:8px;flex-wrap:wrap;margin:4px 0 12px}.search{flex:1;min-width:220px;background:#0b1730;color:#fff;border:1px solid #31508f;border-radius:12px;padding:11px 14px;font-size:16px}
.ap-notes{background:#13234a;border-radius:10px;padding:8px 10px;margin-top:8px!important;white-space:pre-wrap}
.inline{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-top:10px;background:#0b1730;border:1px solid #31508f;border-radius:12px;padding:10px}
.inline label{display:flex;flex-direction:column;gap:4px;font-size:14px;color:#dce7f7}.inline .grow{flex:1;min-width:220px}
.inline input,.inline textarea{background:#081226;color:#fff;border:1px solid #31508f;border-radius:10px;padding:9px;font-size:16px;font-family:inherit}
.cell.blocked{background:repeating-linear-gradient(45deg,#2a1a1f,#2a1a1f 6px,#33202a 6px,#33202a 12px);color:#ffb3c0;font-size:12px;padding:4px 6px;overflow:hidden}
.blocks{list-style:none;padding:0;margin:14px 0 0;display:flex;flex-direction:column;gap:8px}.blocks li{display:flex;justify-content:space-between;align-items:center;gap:10px;background:#0b1730;border:1px solid #31508f;border-radius:12px;padding:8px 12px}
.formbox .chk{flex-direction:row;align-items:center;gap:8px}
.feed{flex:1;min-width:240px;background:#081226;color:#9fd3ff;border:1px solid #31508f;border-radius:10px;padding:10px;font-size:14px}
.steps{color:#dce7f7;font-size:15px;line-height:1.6;padding-left:20px}
.stats.small b{font-size:24px}
.mgrid{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-top:10px}.mhead{text-align:center;font-weight:700;color:#9fd3ff;font-size:14px;padding:4px}
.mday{min-height:92px;background:#0e1b38;border:1px solid #24396b;border-radius:10px;color:#fff;text-align:left;padding:6px;display:flex;flex-direction:column;gap:2px;cursor:pointer;overflow:hidden;font:inherit}
.mday:hover{border-color:#4f8bff}.mday.out{opacity:.4}.mday.today{border-color:#2f80ff;box-shadow:inset 0 0 0 2px #2f80ff}
.mday .num{font-weight:700;font-size:15px}.mday .dot{font-size:11px;background:#1d3f7d;border-radius:6px;padding:1px 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mday .dot.confirmada{background:#14532d}
.mday .more{font-size:11px;color:#9fd3ff}.mday .blk{font-size:12px}
@media(max-width:640px){.search{flex-basis:100%}.mday{min-height:64px;padding:4px}.mday .dot{font-size:0;height:6px;padding:0;width:6px;border-radius:50%;display:inline-block}}
.foot{margin-top:28px;color:#b9c8df;font-size:14px;border-top:1px solid #24396b;padding-top:12px}
`;
