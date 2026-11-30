"use client";
// Panel "Axira por canal": un botón por conexión para que Axira conteste sola.
// Solo enciende/pausa lo que de verdad existe; lo demás muestra su estado real (Próximamente, etc.).
import { useState } from "react";
import { setAxiraChannel, setAxiraFollowUp } from "./actions";

export type ChannelState = {
  id: string; label: string; note: string; switchable: boolean;
  status: string; on: boolean; updated: string | null; followUp: string;
  followUpSwitchable?: boolean; followUpOn?: boolean;
};

const DEMO: ChannelState[] = [
  { id: "whatsapp", label: "WhatsApp", note: "Ejemplo del demo.", switchable: true, status: "Activa", on: true, updated: null, followUp: "Apagado", followUpSwitchable: true, followUpOn: false },
  { id: "llamadas", label: "Llamadas", note: "Ejemplo del demo.", switchable: false, status: "Activa", on: true, updated: null, followUp: "Próximamente" },
  { id: "messenger", label: "Messenger", note: "Ejemplo del demo.", switchable: true, status: "Activa", on: true, updated: null, followUp: "Próximamente" },
  { id: "texto", label: "Texto (SMS)", note: "Ejemplo del demo.", switchable: false, status: "Próximamente", on: false, updated: null, followUp: "Próximamente" },
  { id: "instagram", label: "Instagram", note: "Ejemplo del demo.", switchable: false, status: "Esperando aprobación de Meta", on: false, updated: null, followUp: "Próximamente" },
  { id: "linkedin", label: "LinkedIn", note: "Ejemplo del demo.", switchable: false, status: "Próximamente", on: false, updated: null, followUp: "Próximamente" },
];

export default function AxiraChannels({ mode, initial }: { mode: "live" | "demo"; initial?: ChannelState[] }) {
  const [rows, setRows] = useState<ChannelState[]>(initial ?? DEMO);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const notReady = mode === "live" && rows.some((r) => ["whatsapp", "messenger"].includes(r.id) && !r.switchable);

  async function toggle(row: ChannelState) {
    if (!row.switchable || busy) return;
    const next = !row.on;
    if (mode === "demo") {
      setRows((all) => all.map((r) => (r.id === row.id ? { ...r, on: next, status: next ? "Activa" : "En pausa" } : r)));
      setMsg(`Demo: ${row.label} ${next ? "activado" : "en pausa"}. No se cambió nada real.`);
      return;
    }
    if (!next && !window.confirm(`¿Pausar a Axira en ${row.label}? Los mensajes se seguirán guardando en el CRM, pero nadie contestará solo hasta que la vuelvas a activar.`)) return;
    setBusy(row.id); setMsg("");
    const res = await setAxiraChannel(row.id, next).catch(() => ({ ok: false, error: "No se pudo conectar." }));
    setBusy(null);
    if (res.ok) {
      setRows((all) => all.map((r) => (r.id === row.id ? { ...r, on: next, status: next ? "Activa" : "En pausa" } : r)));
      setMsg(`${row.label}: Axira ${next ? "contesta otra vez" : "en pausa"}.`);
    } else setMsg(res.error || "No se pudo guardar.");
  }

  async function toggleFollowUp(row: ChannelState) {
    if (!row.followUpSwitchable || busy) return;
    const next = !row.followUpOn;
    const apply = () => setRows((all) => all.map((r) => (r.id === row.id ? { ...r, followUpOn: next, followUp: next ? "Activo" : "Apagado" } : r)));
    if (mode === "demo") {
      apply();
      setMsg(`Demo: seguimiento de ${row.label} ${next ? "activado" : "apagado"}. No se cambió nada real.`);
      return;
    }
    if (next && !window.confirm(`¿Activar el seguimiento automático en ${row.label}?\n\nSi un cliente deja de contestar por 4 horas, Axira le escribe UNA vez para retomar la conversación. Solo de 8 a.m. a 8 p.m., dentro de las 24 horas que permite WhatsApp, y nunca a quien pidió no recibir mensajes o está como Perdido.`)) return;
    setBusy(`${row.id}:fu`); setMsg("");
    const res = await setAxiraFollowUp(row.id, next).catch(() => ({ ok: false, error: "No se pudo conectar." }));
    setBusy(null);
    if (res.ok) {
      apply();
      setMsg(`${row.label}: seguimiento ${next ? "activado" : "apagado"}.`);
    } else setMsg(res.error || "No se pudo guardar.");
  }

  return <section className="axira-channels fx-card" aria-label="Axira por canal">
    <div className="axira-channels-head">
      <span>AXIRA POR CANAL</span>
      <h2>¿Dónde contesta Axira?</h2>
      <p>Enciende o pausa que Axira conteste sola en cada conexión. Con “Seguimiento”, Axira le escribe una vez al cliente que dejó de contestar. Los mensajes siempre se guardan en el CRM.</p>
    </div>
    <ul>
      {rows.map((r) => <li key={r.id} data-on={r.on} data-state={r.status}>
        <div className="axira-ch-name"><strong>{r.label}</strong><small>{r.note}</small></div>
        <div className="axira-ch-ctl">
          <span className="axira-ch-label">Contestar</span>
          {r.switchable
            ? <button type="button" role="switch" aria-checked={r.on} disabled={busy === r.id} className="axira-switch"
                aria-label={`Axira contesta en ${r.label}`} onClick={() => toggle(r)}><i /></button>
            : <em className="axira-ch-badge">{r.status}</em>}
          {r.switchable && <small className="axira-ch-state" data-on={r.on}>{r.on ? "ENCENDIDO" : "APAGADO"}</small>}
        </div>
        <div className="axira-ch-ctl">
          <span className="axira-ch-label">Seguimiento</span>
          {r.followUpSwitchable
            ? <button type="button" role="switch" aria-checked={Boolean(r.followUpOn)} disabled={busy === `${r.id}:fu`} className="axira-switch"
                aria-label={`Seguimiento automático de Axira en ${r.label}`} onClick={() => toggleFollowUp(r)}><i /></button>
            : <em className="axira-ch-badge">{r.followUp}</em>}
          {r.followUpSwitchable && <small className="axira-ch-state" data-on={Boolean(r.followUpOn)}>{r.followUpOn ? "ENCENDIDO" : "APAGADO"}</small>}
        </div>
      </li>)}
    </ul>
    {notReady && <p className="axira-channels-note">Los interruptores se activan cuando autorices crear el ajuste en la base. Mientras tanto, Axira sigue contestando como siempre.</p>}
    <p className="axira-channels-msg" role="status" aria-live="polite">{msg}</p>
  </section>;
}
