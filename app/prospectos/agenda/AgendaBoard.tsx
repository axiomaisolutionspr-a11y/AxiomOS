"use client";

import { useState, useTransition } from "react";
import { addAppointment, markLinkSent, setAppointmentStatus } from "./actions";

export type Appointment = {
  id: string; startsAt: string; endsAt: string; name: string; phone: string; email: string; company: string;
  reason: string; channel: string; status: string; linkSentAt: string | null; createdBy: string;
};

const TZ = "America/Puerto_Rico";
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("es-PR", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("es-PR", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const STATUS_LABEL: Record<string, string> = { agendada: "Agendada", confirmada: "Confirmada", completada: "Completada", cancelada: "Cancelada", no_asistio: "No asistió" };
const CHANNEL_LABEL: Record<string, string> = { whatsapp: "WhatsApp", web: "Página web", messenger: "Messenger", instagram: "Instagram", equipo: "Equipo" };

export default function AgendaBoard({ items, error }: { items: Appointment[]; error: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const [showPast, setShowPast] = useState(false);
  const [now] = useState(() => Date.now());
  const visible = items.filter((a) => showPast || new Date(a.endsAt).getTime() >= now - 3600_000);
  const groups = new Map<string, Appointment[]>();
  for (const a of visible) { const k = dayKey(a.startsAt); groups.set(k, [...(groups.get(k) || []), a]); }
  const upcoming = items.filter((a) => ["agendada", "confirmada"].includes(a.status) && new Date(a.startsAt).getTime() >= now).length;

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) => start(async () => { const r = await fn(); setMsg(r.ok ? "Guardado." : r.error || "Error."); });

  return (
    <main className="agenda">
      <style>{CSS}</style>
      <header>
        <a href="/prospectos/simple">← Volver al CRM</a>
        <h1>📅 Agenda de citas</h1>
        <p>Axira consulta esta agenda y agenda los demos cuando un cliente lo pide. Horario: lunes a viernes, 9:00 a. m. – 5:00 p. m., citas de 30 minutos.</p>
        <p className="count">{upcoming} {upcoming === 1 ? "cita próxima" : "citas próximas"}</p>
      </header>
      {error && <p className="err">{error}</p>}
      {msg && <p className="msg" role="status">{msg}</p>}

      <details className="add">
        <summary>+ Agendar una cita a mano</summary>
        <form action={(fd) => act(() => addAppointment(fd))}>
          <label>Fecha<input type="date" name="fecha" required /></label>
          <label>Hora<input type="time" name="hora" step={1800} min="09:00" max="16:30" required /></label>
          <label>Nombre<input name="nombre" required maxLength={120} /></label>
          <label>Teléfono<input name="telefono" maxLength={40} /></label>
          <label>Correo<input name="correo" type="email" maxLength={160} /></label>
          <label>Negocio<input name="empresa" maxLength={160} /></label>
          <label className="wide">Motivo<input name="motivo" defaultValue="Demo" maxLength={400} /></label>
          <button disabled={pending}>Agendar</button>
        </form>
      </details>

      <label className="past"><input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} /> Ver también las de los últimos 7 días</label>

      {!error && groups.size === 0 && <p className="empty">No hay citas en la agenda todavía.</p>}
      {[...groups.entries()].map(([day, list]) => (
        <section key={day}>
          <h2>{day}</h2>
          {list.map((a) => (
            <article key={a.id} className={`st-${a.status}`}>
              <div className="when"><strong>{time(a.startsAt)}</strong><span>{STATUS_LABEL[a.status] || a.status}</span></div>
              <div className="who">
                <strong>{a.name}{a.company ? ` · ${a.company}` : ""}</strong>
                <span>{a.reason}</span>
                <span>{[a.phone, a.email].filter(Boolean).join(" · ") || "Sin contacto"}</span>
                <span className="meta">Por {a.createdBy === "axira" ? "Axira" : "el equipo"} · {CHANNEL_LABEL[a.channel] || a.channel}{a.linkSentAt ? " · enlace enviado ✓" : " · falta enviar el enlace"}</span>
              </div>
              <div className="btns">
                {a.phone && <a href={`https://wa.me/${a.phone.replace(/\D/g, "").replace(/^(\d{10})$/, "1$1")}`} target="_blank" rel="noreferrer">WhatsApp</a>}
                {!a.linkSentAt && <button disabled={pending} onClick={() => act(() => markLinkSent(a.id))}>Enlace enviado</button>}
                {a.status === "agendada" && <button disabled={pending} onClick={() => act(() => setAppointmentStatus(a.id, "confirmada"))}>Confirmar</button>}
                {["agendada", "confirmada"].includes(a.status) && <button disabled={pending} onClick={() => act(() => setAppointmentStatus(a.id, "completada"))}>Completada</button>}
                {["agendada", "confirmada"].includes(a.status) && <button disabled={pending} className="danger" onClick={() => { if (confirm("¿Cancelar esta cita? El horario queda libre otra vez.")) act(() => setAppointmentStatus(a.id, "cancelada")); }}>Cancelar</button>}
              </div>
            </article>
          ))}
        </section>
      ))}
    </main>
  );
}

const CSS = `
.agenda{min-height:100vh;background:#060d1f;color:#eef3fb;font:16px/1.5 system-ui,sans-serif;padding:20px;max-width:980px;margin:0 auto}
.agenda header a{color:#7fd3ff;text-decoration:none}.agenda h1{font-size:26px;margin:8px 0}.agenda header p{color:#cfdaec;margin:4px 0}
.agenda .count{color:#7fffb0;font-weight:600}.agenda .err{color:#ffb4b4}.agenda .msg{color:#7fffb0}
.agenda h2{font-size:17px;text-transform:capitalize;color:#9fd8ff;margin:22px 0 8px;border-bottom:1px solid #1d2b4d;padding-bottom:4px}
.agenda article{display:grid;grid-template-columns:110px 1fr auto;gap:12px;align-items:center;background:#0e1830;border:1px solid #22345f;border-radius:12px;padding:12px;margin:8px 0}
@media(max-width:680px){.agenda article{grid-template-columns:1fr}}
.agenda .when strong{font-size:18px;display:block}.agenda .when span{font-size:13px;color:#9fd8ff}
.agenda .who strong{display:block}.agenda .who span{display:block;color:#d5e0f2;font-size:15px}.agenda .who .meta{color:#9fb1cc;font-size:13px}
.agenda .btns{display:flex;flex-wrap:wrap;gap:6px}
.agenda button,.agenda .btns a{background:#1c2d55;color:#fff;border:1px solid #33508c;border-radius:8px;padding:7px 10px;font-size:14px;cursor:pointer;text-decoration:none}
.agenda .btns a{background:#14532d;border-color:#22803f}.agenda .danger{background:#4a1520;border-color:#8a2a3a}
.agenda .st-cancelada,.agenda .st-completada,.agenda .st-no_asistio{opacity:.6}
.agenda .add{background:#0e1830;border:1px solid #22345f;border-radius:12px;padding:10px 14px;margin:14px 0}
.agenda .add summary{cursor:pointer;color:#7fd3ff;font-weight:600}
.agenda form{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;margin-top:10px}
.agenda form label{display:flex;flex-direction:column;font-size:14px;color:#cfdaec}.agenda form .wide{grid-column:1/-1}
.agenda input{background:#081226;color:#fff;border:1px solid #33508c;border-radius:8px;padding:8px;font-size:16px}
.agenda .past{display:flex;gap:8px;align-items:center;color:#cfdaec;font-size:14px}.agenda .empty{color:#cfdaec}
`;
