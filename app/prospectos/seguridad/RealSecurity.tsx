"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { agregarEquipo, agregarZona, cambiarIncidente, cambiarModo, crearSitio, probarEvento } from "./actions";

type Site = { id: string; name: string; address: string | null; alarm_mode: "disarmed" | "stay" | "away"; alert_phones: string[] };
type Zone = { id: string; site_id: string; name: string; restricted: boolean };
type Device = { id: string; site_id: string; zone_id: string | null; kind: string; name: string; sensor_type: string | null; vendor: string | null; status: string; last_seen_at: string | null };
type Incident = { id: string; site_id: string; zone_id: string | null; priority: string; title: string; status: string; opened_at: string; sop: string[]; close_reason: string | null };
type Event = { id: string; site_id: string; zone_id: string | null; device_id: string | null; type: string; occurred_at: string; extra: { armed?: boolean; ignoredReason?: string } | null };
type Alert = { incident_id: string; to_phone: string; status: string; error: string | null; created_at: string };
export type Overview = { sites: Site[]; zones: Zone[]; devices: Device[]; incidents: Incident[]; events: Event[]; alerts: Alert[] };
type Setup = { bridge: boolean; alerts: { ok: boolean; reason: string }; preview: boolean };

const MODES = { disarmed: "Desarmada", stay: "Armada · presente", away: "Armada · total" } as const;
const STATUS: Record<string, string> = { open: "Abierto", acknowledged: "Reconocido", dispatched: "Despachado", on_scene: "En escena", resolved: "Resuelto", false_alarm: "Falsa alarma" };
const SENSORS: Record<string, string> = { door: "Puerta", window: "Ventana", glass: "Rotura de cristal", motion: "Movimiento", smoke: "Humo / fuego", panic: "Pánico" };
const TEST_TYPE: Record<string, string> = { camera: "person_detected", door: "door_forced" };
const SENSOR_EVENT: Record<string, string> = { door: "door_forced", window: "door_forced", glass: "glass_break", motion: "motion", smoke: "smoke", panic: "panic" };
const TZ = "America/Puerto_Rico";
const when = (v: string) => new Date(v).toLocaleString("es-PR", { timeZone: TZ, dateStyle: "short", timeStyle: "medium" });
const masked = (p: string) => p.replace(/^\+1(\d{3})\d{3}(\d{4})$/, "($1) •••-$2");

export default function RealSecurity({ data, setup }: { data: Overview; setup: Setup }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState("");
  const [siteId, setSiteId] = useState(data.sites[0]?.id ?? "");
  const [closing, setClosing] = useState<{ id: string; to: string; note: string } | null>(null);

  // Las alertas llegan solas: se refresca cada 10 s.
  useEffect(() => { const t = setInterval(() => router.refresh(), 10000); return () => clearInterval(t); }, [router]);

  const act = (p: Promise<{ ok: boolean; error?: string; message?: string }>, after?: () => void) => start(async () => {
    const r = await p; setNotice(r.ok ? r.message || "Listo." : r.error || "No se pudo."); if (r.ok) { after?.(); router.refresh(); }
  });
  const form = (fn: (f: FormData) => Promise<{ ok: boolean; error?: string; message?: string }>) => (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const el = e.currentTarget; const f = new FormData(el); act(fn(f), () => el.reset());
  };

  const site = data.sites.find(s => s.id === siteId) ?? data.sites[0];
  const zones = data.zones.filter(z => z.site_id === site?.id);
  const devices = data.devices.filter(d => d.site_id === site?.id);
  const incidents = data.incidents.filter(i => i.site_id === site?.id);
  const open = incidents.filter(i => i.status !== "resolved" && i.status !== "false_alarm");
  const zoneName = (id: string | null) => zones.find(z => z.id === id)?.name ?? "—";
  const deviceName = (id: string | null) => devices.find(d => d.id === id)?.name ?? id ?? "—";

  return (
    <main className="scc sci">
      <header className="scc-top">
        <div>
          <p className="scc-eyebrow">AxiomAI Security · Real</p>
          <h1>Cámaras y alarma</h1>
          <p className="scc-sub">Eventos reales del puente local. Se actualiza cada 10 segundos.</p>
        </div>
        <div className="scc-ctrl"><a className="sci-link" href="/prospectos/simple">Volver al CRM</a><a className="sci-link" href="/seguridad/instalaciones">Demo simulado</a></div>
      </header>

      <div className="scc-card sci-setup">
        <h2>Estado de la conexión</h2>
        <ul className="small">
          <li>{setup.bridge ? "✅" : "⚠️"} Puente local: {setup.bridge ? "secreto configurado (SECURITY_BRIDGE_SECRET)" : "falta SECURITY_BRIDGE_SECRET en Vercel"}</li>
          <li>{setup.alerts.ok ? "✅" : "⚠️"} Alertas por SMS (Telnyx): {setup.alerts.ok ? "activas" : setup.alerts.reason}</li>
          {setup.preview && <li>ℹ️ Esto es Preview: comparte la base de producción y nunca envía SMS.</li>}
        </ul>
      </div>

      <p className="sci-notice" role="status" aria-live="polite">{pending ? "Guardando…" : notice}</p>

      <div className="sci-grid">
        <aside className="scc-card sci-clients" aria-label="Clientes">
          <h2>Clientes</h2>
          <ul>{data.sites.map(s => {
            const n = data.incidents.filter(i => i.site_id === s.id && i.status !== "resolved" && i.status !== "false_alarm").length;
            return <li key={s.id}><button type="button" className={s.id === site?.id ? "on" : ""} aria-pressed={s.id === site?.id} onClick={() => setSiteId(s.id)}>
              <strong>{s.name}</strong><span className={`sci-mode m-${s.alarm_mode}`}>{MODES[s.alarm_mode]}</span>{n > 0 && <span className="sci-badge p1">{n} alerta{n > 1 ? "s" : ""}</span>}
            </button></li>;
          })}</ul>
          <form className="sci-form" onSubmit={form(crearSitio)}>
            <h3>Nuevo cliente</h3>
            <label>Nombre<input name="name" required maxLength={120} /></label>
            <label>Dirección<input name="address" maxLength={200} /></label>
            <label>Teléfonos para alertas SMS<input name="phones" inputMode="tel" placeholder="787-555-0123, 939-555-0199" /></label>
            <button type="submit" className="primary" disabled={pending}>Crear cliente</button>
          </form>
        </aside>

        {site ? <section className="sci-main">
          <div className="scc-card sci-panel">
            <div className="sci-panel-head">
              <div><h2>Alarma · {site.name}</h2><p className="muted small">{site.address || "Sin dirección"} · ID del cliente para el puente: <code>{site.id}</code></p>
                <p className="muted small">Alertas a: {site.alert_phones.length ? site.alert_phones.map(masked).join(", ") : "ningún teléfono"}</p></div>
              <div className={`sci-state m-${site.alarm_mode}`}>{MODES[site.alarm_mode]}</div>
            </div>
            <div className="sci-modes" role="group" aria-label="Modo de la alarma">
              {(Object.keys(MODES) as Array<keyof typeof MODES>).map(m => <button key={m} type="button" className={site.alarm_mode === m ? "on" : ""} aria-pressed={site.alarm_mode === m} disabled={pending} onClick={() => act(cambiarModo(site.id, m))}>
                {m === "disarmed" ? "Desarmar" : m === "stay" ? "Armar presente" : "Armar total"}</button>)}
            </div>
          </div>

          <div className="scc-card">
            <h2>Equipos</h2>
            {devices.length === 0 ? <p className="muted small">Registra la cámara y copia su ID en el puente.</p> :
              <ul className="sci-list">{devices.map(d => <li key={d.id}>
                <span className={d.status === "online" && d.last_seen_at ? "sci-dot on" : "sci-dot"} title={d.last_seen_at ? `Último aviso ${when(d.last_seen_at)}` : "Nunca ha enviado avisos"} />
                <span><strong>{d.name}</strong><small>{d.kind === "camera" ? "Cámara" : d.kind === "door" ? "Puerta" : SENSORS[d.sensor_type ?? ""] ?? "Sensor"} · {zoneName(d.zone_id)} · ID <code>{d.id}</code>{d.last_seen_at ? ` · último aviso ${when(d.last_seen_at)}` : " · sin avisos todavía"}</small></span>
                <button type="button" disabled={pending} title="Crea el mismo evento que mandaría el equipo. Si las alertas están activas, manda el SMS real." onClick={() => act(probarEvento(site.id, d.id, TEST_TYPE[d.kind] ?? SENSOR_EVENT[d.sensor_type ?? ""] ?? "motion"))}>Probar</button>
                <span />
              </li>)}</ul>}
            <form className="sci-form sci-inline" onSubmit={form(agregarEquipo)}>
              <input type="hidden" name="siteId" value={site.id} />
              <label>Nombre del equipo<input name="name" required maxLength={80} placeholder="Ej.: Cámara entrada" /></label>
              <label>Zona<select name="zoneId" required>{zones.map(z => <option key={z.id} value={z.id}>{z.name}</option>)}</select></label>
              <label>Tipo<select name="kind"><option value="camera">Cámara</option><option value="door">Puerta</option><option value="sensor">Sensor</option></select></label>
              <label>Si es sensor<select name="sensorType"><option value="">—</option>{Object.entries(SENSORS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label>Marca<input name="vendor" maxLength={60} placeholder="Ej.: Reolink" /></label>
              <button type="submit" disabled={pending || zones.length === 0}>Registrar equipo</button>
              <p className="muted small sci-wide">{zones.length === 0 ? "Primero agrega una zona." : "Aquí no van usuarios ni contraseñas: la cámara solo le avisa al puente local."}</p>
            </form>
            <form className="sci-form sci-inline" onSubmit={form(agregarZona)}>
              <input type="hidden" name="siteId" value={site.id} />
              <label>Nueva zona<input name="name" required maxLength={60} placeholder="Ej.: Entrada" /></label>
              <label className="sci-check"><input type="checkbox" name="restricted" defaultChecked /> Área restringida</label>
              <button type="submit" disabled={pending}>Agregar zona</button>
            </form>
          </div>
        </section> : <section className="sci-main"><div className="scc-card"><p>Crea el primer cliente para empezar.</p></div></section>}

        <aside className="sci-side">
          <div className="scc-card">
            <h2>Alertas ({open.length})</h2>
            {incidents.length === 0 && <p className="muted small">Sin alertas.</p>}
            {incidents.map(inc => <article key={inc.id} className={`sci-inc ${inc.priority.toLowerCase()}`}>
              <header><span className={`sci-badge ${inc.priority.toLowerCase()}`}>{inc.priority}</span><strong>{inc.title}</strong></header>
              <p className="small">{zoneName(inc.zone_id)} · {when(inc.opened_at)} · {STATUS[inc.status] ?? inc.status}{inc.close_reason ? ` · ${inc.close_reason}` : ""}</p>
              {inc.status !== "resolved" && inc.status !== "false_alarm" && <>
                <ol className="small">{inc.sop.map(p => <li key={p}>{p}</li>)}</ol>
                {closing?.id === inc.id ? <form className="sci-form" onSubmit={e => { e.preventDefault(); act(cambiarIncidente(inc.id, closing.to, closing.note), () => setClosing(null)); }}>
                  <label>Nota de cierre<input autoFocus required maxLength={300} value={closing.note} onChange={e => setClosing({ ...closing, note: e.target.value })} /></label>
                  <div className="sci-actions"><button type="submit" className="primary" disabled={pending}>Cerrar</button><button type="button" onClick={() => setClosing(null)}>Cancelar</button></div>
                </form> : <div className="sci-actions">
                  {inc.status === "open" && <button type="button" className="primary" disabled={pending} onClick={() => act(cambiarIncidente(inc.id, "acknowledged", ""))}>Reconocer</button>}
                  <button type="button" onClick={() => setClosing({ id: inc.id, to: "false_alarm", note: "" })}>Falsa alarma</button>
                  <button type="button" onClick={() => setClosing({ id: inc.id, to: "resolved", note: "" })}>Resuelto</button>
                </div>}
              </>}
              {data.alerts.filter(a => a.incident_id === inc.id).map(a => <p key={a.to_phone + a.created_at} className="muted small">SMS a {masked(a.to_phone)}: {a.status === "sent" ? "enviado" : a.status === "skipped" ? `no enviado (${a.error ?? "alertas apagadas"})` : a.status === "failed" ? `falló (${a.error ?? ""})` : a.status}</p>)}
            </article>)}
          </div>
          <div className="scc-card">
            <h2>Últimos avisos</h2>
            <ul className="sci-log">{data.events.filter(e => e.site_id === site?.id).map(e => <li key={e.id}><small>{when(e.occurred_at)}</small> {deviceName(e.device_id)}: {e.type}{e.extra?.ignoredReason ? ` (${e.extra.ignoredReason})` : ""}</li>)}</ul>
          </div>
        </aside>
      </div>
    </main>
  );
}
