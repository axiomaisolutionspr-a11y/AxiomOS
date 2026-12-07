"use client";

import { useEffect, useRef, useState } from "react";
import { axiraIncidentMessage, PRIORITIES, STATUS_LABELS } from "../../lib/security/engine.mjs";
import {
  addCamera, addSensor, addZone, ALARM_MODES, CAMERA_KINDS, CAMERA_PROTOCOLS, cameraEvent, createInstallation, createInstallationCenter,
  demoInstallations, entryDelayExpired, removeDevice, SENSOR_TYPES, sensorArmed, setAlarmMode, triggerSensor,
} from "../../lib/security/installations.mjs";

type Zone = { name: string; restricted: boolean };
type Camera = { id: string; name: string; zoneId: string; kind: string; protocol: string; brand: string; host: string; ai: { person: boolean; vehicle: boolean }; status: "online" | "offline"; connected: boolean };
type Sensor = { id: string; name: string; zoneId: string; type: string };
type Inst = { id: string; clientName: string; address: string; zones: Record<string, Zone>; cameras: Camera[]; sensors: Sensor[]; alarm: { mode: string; changedAt: string | null; changedBy: string | null }; log: Array<{ ts: string; kind: string; text: string }> };
type Incident = { id: string; priority: string; title: string; zoneId: string; zoneName: string; status: string; openedAt: string; ackDueAt: string; eventIds: string[]; sop: string[]; timeline: unknown[] };
type Center = { state: { incidents: Incident[]; seq: number }; queue(): Incident[]; transition(id: string, to: string, opts?: { by?: string; reason?: string; at?: string }): Incident };
const demo = () => demoInstallations() as unknown as Inst[];
const centerFor = (i: Inst) => createInstallationCenter(i) as unknown as Center;
type Store = { insts: Inst[]; centers: Record<string, Center>; selected: string; pending: Record<string, { sensorId: string; until: number; seconds: number }> };

// Fase simulada: todo vive en este navegador (localStorage). No va a la base ni a ningún equipo.
const KEY = "axiomai-seguridad-instalaciones-v1";
const TZ = "America/Puerto_Rico";
const fmt = (iso: string) => new Date(iso).toLocaleTimeString("es-PR", { timeZone: TZ, hour: "numeric", minute: "2-digit", second: "2-digit" });

function build(insts: Inst[], saved: Record<string, Incident[]> = {}): Store {
  const centers: Record<string, Center> = {};
  for (const i of insts) {
    const cc = centerFor(i);
    const incs = saved[i.id] ?? [];
    cc.state.incidents.push(...incs);
    cc.state.seq = incs.length;
    centers[i.id] = cc;
  }
  return { insts, centers, selected: insts[0]?.id ?? "", pending: {} };
}

function load(): Store {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const data = JSON.parse(raw) as { insts: Inst[]; incidents: Record<string, Incident[]>; selected?: string };
      if (Array.isArray(data.insts) && data.insts.length) { const s = build(data.insts, data.incidents); if (data.selected && data.insts.some(i => i.id === data.selected)) s.selected = data.selected; return s; }
    }
  } catch { /* datos dañados: se empieza con el demo */ }
  return build(demo());
}

function save(s: Store) {
  try {
    const incidents = Object.fromEntries(Object.entries(s.centers).map(([id, cc]) => [id, cc.state.incidents]));
    window.localStorage.setItem(KEY, JSON.stringify({ insts: s.insts, incidents, selected: s.selected }));
  } catch { /* sin espacio: sigue funcionando sin guardar */ }
}

export default function SecurityInstallations() {
  const [store, setStore] = useState<Store>(load);
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [closing, setClosing] = useState<{ id: string; to: "resolved" | "false_alarm"; note: string } | null>(null);

  const inst = store.insts.find(i => i.id === store.selected) ?? store.insts[0];
  const cc = inst ? store.centers[inst.id] : null;

  const storeRef = useRef(store);
  useEffect(() => { storeRef.current = store; }, [store]);

  // Aplica un cambio una sola vez (fuera del actualizador de estado) y guarda.
  function apply(fn: (s: Store) => string | void) {
    const next = { ...storeRef.current };
    try { const msg = fn(next); setNotice(msg || ""); } catch (e) { setNotice(e instanceof Error ? e.message : "No se pudo completar."); }
    save(next);
    storeRef.current = next;
    setStore(next);
  }

  // Reloj de las cámaras y cuenta regresiva del retardo de entrada.
  useEffect(() => {
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      const cur = storeRef.current;
      const due = Object.entries(cur.pending).filter(([, p]) => p.until <= n);
      if (!due.length) return;
      const next = { ...cur, pending: { ...cur.pending } };
      const msgs: string[] = [];
      for (const [instId, p] of due) {
        delete next.pending[instId];
        const i = next.insts.find(x => x.id === instId);
        if (!i) continue;
        const r = entryDelayExpired(i, next.centers[instId], p.sensorId, { ts: new Date(n).toISOString() });
        msgs.push(r.armed ? `¡Alarma en ${i.clientName}! No se desarmó a tiempo.` : `${i.clientName}: desarmada a tiempo, sin alarma.`);
      }
      save(next);
      storeRef.current = next;
      setStore(next);
      setNotice(msgs.join(" "));
    }, 1000);
    return () => clearInterval(t);
  }, []);

  if (!inst || !cc) return null;
  const queue = cc.queue();
  const closed = cc.state.incidents.filter(i => i.status === "resolved" || i.status === "false_alarm").slice(-5).reverse();
  const pending = store.pending[inst.id];
  const zoneName = (id: string) => inst.zones[id]?.name ?? id;
  const ts = () => new Date().toISOString();

  return (
    <main className="scc sci">
      <header className="scc-top">
        <div>
          <p className="scc-eyebrow">AxiomAI Security · Módulo para compañías de seguridad</p>
          <h1>Cámaras y alarma de tus clientes</h1>
          <p className="scc-sub">Simulado: no se conecta a equipos reales ni guarda contraseñas. Los datos quedan solo en este navegador.</p>
        </div>
        <div className="scc-ctrl">
          <a className="sci-link" href="/seguridad">Abrir Command Center</a>
          <button type="button" onClick={() => { if (window.confirm("¿Borrar todo y volver a los clientes de ejemplo?")) { const s = build(demo()); save(s); setStore(s); setNotice("Se restauraron los clientes de ejemplo."); } }}>Restablecer demo</button>
        </div>
      </header>

      <p className="sci-notice" role="status" aria-live="polite">{notice}</p>

      <div className="sci-grid">
        <aside className="scc-card sci-clients" aria-label="Clientes">
          <h2>Clientes protegidos</h2>
          <ul>{store.insts.map(i => {
            const open = store.centers[i.id]?.queue() ?? [];
            const top = open[0]?.priority;
            return <li key={i.id}><button type="button" className={i.id === inst.id ? "on" : ""} aria-pressed={i.id === inst.id} onClick={() => apply(s => { s.selected = i.id; })}>
              <strong>{i.clientName}</strong><span className={`sci-mode m-${i.alarm.mode}`}>{ALARM_MODES[i.alarm.mode as keyof typeof ALARM_MODES].label}</span>
              {top && <span className={`sci-badge ${top.toLowerCase()}`}>{open.length} alerta{open.length > 1 ? "s" : ""}</span>}
            </button></li>;
          })}</ul>
          <form className="sci-form" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); const form = e.currentTarget;
            apply(s => { const i = createInstallation({ clientName: String(f.get("name")), address: String(f.get("address")), zones: [{ name: "Entrada" }] }, new Set(s.insts.map(x => x.id))); s.insts = [...s.insts, i as unknown as Inst]; s.centers = { ...s.centers, [i.id]: centerFor(i as unknown as Inst) }; s.selected = i.id; form.reset(); return `Cliente ${i.clientName} agregado. Ahora añade sus zonas, cámaras y sensores.`; }); }}>
            <h3>Agregar cliente</h3>
            <label>Nombre<input name="name" required maxLength={120} placeholder="Ej.: Ferretería El Coquí" /></label>
            <label>Dirección<input name="address" maxLength={200} placeholder="Opcional" /></label>
            <button type="submit" className="primary">Agregar</button>
          </form>
        </aside>

        <section className="sci-main">
          <div className="scc-card sci-panel">
            <div className="sci-panel-head">
              <div><h2>Alarma · {inst.clientName}</h2><p className="muted small">{inst.address || "Sin dirección"}</p></div>
              <div className={`sci-state m-${inst.alarm.mode}`}>{ALARM_MODES[inst.alarm.mode as keyof typeof ALARM_MODES].label}</div>
            </div>
            <div className="sci-modes" role="group" aria-label="Modo de la alarma">
              {(Object.keys(ALARM_MODES) as Array<keyof typeof ALARM_MODES>).map(m => <button key={m} type="button" className={inst.alarm.mode === m ? "on" : ""} aria-pressed={inst.alarm.mode === m}
                onClick={() => apply(s => { const i = s.insts.find(x => x.id === inst.id)!; setAlarmMode(i, m, { by: "Central (demo)", ts: ts() }); return ALARM_MODES[m].help; })}>
                {m === "disarmed" ? "Desarmar" : m === "stay" ? "Armar presente" : "Armar total"}</button>)}
            </div>
            <p className="muted small">{ALARM_MODES[inst.alarm.mode as keyof typeof ALARM_MODES].help} En el sistema real se usa el código del cliente; aquí no se pide ninguno.</p>
            {pending && <p className="sci-delay" role="alert">⏱ Retardo de entrada: {Math.min(pending.seconds, Math.max(0, Math.ceil((pending.until - now) / 1000)))} s para desarmar ({inst.sensors.find(x => x.id === pending.sensorId)?.name}).</p>}

            <h3>Sensores</h3>
            {inst.sensors.length === 0 ? <p className="muted small">Todavía no hay sensores.</p> :
              <ul className="sci-list">{inst.sensors.map(sn => {
                const armed = sensorArmed(sn, inst.alarm.mode);
                return <li key={sn.id}>
                  <span className={armed ? "sci-dot on" : "sci-dot"} title={armed ? "Activo en este modo" : "Inactivo en este modo"} />
                  <span><strong>{sn.name}</strong><small>{SENSOR_TYPES[sn.type as keyof typeof SENSOR_TYPES].label} · {zoneName(sn.zoneId)}</small></span>
                  <button type="button" onClick={() => apply(s => {
                    const i = s.insts.find(x => x.id === inst.id)!;
                    const r = triggerSensor(i, s.centers[i.id], sn.id, { ts: ts(), honorEntryDelay: true });
                    if (r.pending) { s.pending = { ...s.pending, [i.id]: { sensorId: sn.id, until: Date.now() + r.entryDelay * 1000, seconds: r.entryDelay } }; return `${sn.name} abierta: tienes ${r.entryDelay} s para desarmar.`; }
                    return r.armed ? `¡Alarma! ${r.result?.incident ? `${r.result.incident.id} · ${r.result.incident.title}` : ""}` : "Alarma desarmada: solo se anotó en la bitácora.";
                  })}>Simular</button>
                  <button type="button" className="sci-x" aria-label={`Quitar ${sn.name}`} onClick={() => apply(s => { removeDevice(s.insts.find(x => x.id === inst.id)!, sn.id); })}>×</button>
                </li>;
              })}</ul>}
            <form className="sci-form sci-inline" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); const form = e.currentTarget;
              apply(s => { const sn = addSensor(s.insts.find(x => x.id === inst.id)!, { name: String(f.get("name")), zoneId: String(f.get("zone")), type: String(f.get("type")) }); form.reset(); return `Sensor ${sn.name} agregado.`; }); }}>
              <label>Nombre del sensor<input name="name" required maxLength={80} placeholder="Ej.: Puerta trasera" /></label>
              <label>Zona<select name="zone">{Object.entries(inst.zones).map(([id, z]) => <option key={id} value={id}>{z.name}</option>)}</select></label>
              <label>Tipo<select name="type">{Object.entries(SENSOR_TYPES).map(([id, t]) => <option key={id} value={id}>{t.label}</option>)}</select></label>
              <button type="submit">Agregar sensor</button>
            </form>
          </div>

          <div className="scc-card">
            <h2>Cámaras</h2>
            <div className="sci-cams">{inst.cameras.map(c => (
              <article key={c.id} className={`sci-cam${c.status === "offline" ? " off" : ""}`}>
                <div className="sci-video" aria-label={`Vista simulada de ${c.name}`}>
                  <span className="sci-rec">{c.status === "offline" ? "SIN SEÑAL" : "● SIMULADO"}</span>
                  <span className="sci-zone">{zoneName(c.zoneId)}</span>
                  <span className="sci-time">{new Date(now).toLocaleTimeString("es-PR", { timeZone: TZ })}</span>
                </div>
                <strong>{c.name}</strong>
                <small>{CAMERA_KINDS[c.kind as keyof typeof CAMERA_KINDS]} · {c.brand || "Marca sin indicar"} · {CAMERA_PROTOCOLS[c.protocol as keyof typeof CAMERA_PROTOCOLS]}{c.host ? ` · ${c.host}` : ""}</small>
                <small className="muted">Analítica: {[c.ai.person && "personas", c.ai.vehicle && "vehículos"].filter(Boolean).join(" y ") || "apagada"} · Conexión real: pendiente</small>
                <div className="sci-actions">
                  <button type="button" disabled={c.status === "offline"} onClick={() => apply(s => { const i = s.insts.find(x => x.id === inst.id)!; const r = cameraEvent(i, s.centers[i.id], c.id, "person", { ts: ts() }); return r.ignored || (r.result?.incident ? `${r.result.incident.id} · ${r.result.incident.title}` : "Persona detectada: anotada (alarma desarmada)."); })}>Persona</button>
                  <button type="button" disabled={c.status === "offline"} onClick={() => apply(s => { const i = s.insts.find(x => x.id === inst.id)!; const r = cameraEvent(i, s.centers[i.id], c.id, "vehicle", { ts: ts() }); return r.ignored || "Vehículo detectado: anotado."; })}>Vehículo</button>
                  <button type="button" onClick={() => apply(s => { const i = s.insts.find(x => x.id === inst.id)!; cameraEvent(i, s.centers[i.id], c.id, c.status === "offline" ? "online" : "offline", { ts: ts() }); })}>{c.status === "offline" ? "Reconectar" : "Sin señal"}</button>
                  <button type="button" className="sci-x" aria-label={`Quitar ${c.name}`} onClick={() => apply(s => { removeDevice(s.insts.find(x => x.id === inst.id)!, c.id); })}>×</button>
                </div>
              </article>))}
              {inst.cameras.length === 0 && <p className="muted small">Todavía no hay cámaras.</p>}
            </div>
            <form className="sci-form sci-inline" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); const form = e.currentTarget;
              apply(s => { const c = addCamera(s.insts.find(x => x.id === inst.id)!, { name: String(f.get("name")), zoneId: String(f.get("zone")), kind: String(f.get("kind")), protocol: String(f.get("protocol")), brand: String(f.get("brand")), host: String(f.get("host")), ai: { person: f.get("person") === "on", vehicle: f.get("vehicle") === "on" } }); form.reset(); return `Cámara ${c.name} agregada.`; }); }}>
              <label>Nombre de la cámara<input name="name" required maxLength={80} placeholder="Ej.: Cámara estacionamiento" /></label>
              <label>Zona<select name="zone">{Object.entries(inst.zones).map(([id, z]) => <option key={id} value={id}>{z.name}</option>)}</select></label>
              <label>Tipo<select name="kind">{Object.entries(CAMERA_KINDS).map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select></label>
              <label>Conexión<select name="protocol">{Object.entries(CAMERA_PROTOCOLS).map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select></label>
              <label>Marca<input name="brand" maxLength={60} placeholder="Ej.: Hikvision" /></label>
              <label>IP o equipo<input name="host" maxLength={255} placeholder="Ej.: 192.168.1.20" /></label>
              <label className="sci-check"><input type="checkbox" name="person" defaultChecked /> Detectar personas</label>
              <label className="sci-check"><input type="checkbox" name="vehicle" /> Detectar vehículos</label>
              <button type="submit">Agregar cámara</button>
              <p className="muted small sci-wide">No escribas usuario ni contraseña de la cámara. La conexión real se configura después, de forma segura y con autorización.</p>
            </form>
          </div>

          <div className="scc-card">
            <h2>Zonas</h2>
            <p className="small">{Object.values(inst.zones).map(z => z.name).join(" · ") || "Sin zonas"}</p>
            <form className="sci-form sci-inline" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); const form = e.currentTarget;
              apply(s => { const i = s.insts.find(x => x.id === inst.id)!; addZone(i, { name: String(f.get("name")), restricted: f.get("restricted") === "on" }); form.reset(); return "Zona agregada."; }); }}>
              <label>Nombre de la zona<input name="name" required maxLength={60} placeholder="Ej.: Almacén" /></label>
              <label className="sci-check"><input type="checkbox" name="restricted" defaultChecked /> Área restringida</label>
              <button type="submit">Agregar zona</button>
            </form>
          </div>
        </section>

        <aside className="sci-side">
          <div className="scc-card">
            <h2>Alertas ({queue.length})</h2>
            {queue.length === 0 ? <p className="muted small">Sin alertas abiertas.</p> : queue.map(inc => (
              <article key={inc.id} className={`sci-inc ${inc.priority.toLowerCase()}`}>
                <header><span className={`sci-badge ${inc.priority.toLowerCase()}`}>{inc.priority} · {PRIORITIES[inc.priority as keyof typeof PRIORITIES].label}</span><strong>{inc.title}</strong></header>
                <p className="small">{inc.zoneName} · {fmt(inc.openedAt)} · {STATUS_LABELS[inc.status as keyof typeof STATUS_LABELS]}</p>
                <ol className="small">{inc.sop.map(p => <li key={p}>{p}</li>)}</ol>
                <details><summary className="small">Mensaje de Axira para el cliente</summary><p className="small sci-axira">{axiraIncidentMessage(inc, { audience: "cliente" })}</p><p className="muted small">No se envía nada: es una vista previa.</p></details>
                {closing?.id === inc.id ? <form className="sci-form" onSubmit={e => { e.preventDefault(); const c = closing; apply(s => { s.centers[inst.id].transition(c.id, c.to, { reason: c.note, by: "Central (demo)" }); setClosing(null); return `${c.id} cerrado.`; }); }}>
                  <label>Nota de cierre<input autoFocus required maxLength={300} value={closing.note} onChange={e => setClosing({ ...closing, note: e.target.value })} placeholder="Ej.: El cliente olvidó desarmar" /></label>
                  <div className="sci-actions"><button type="submit" className="primary">{closing.to === "false_alarm" ? "Cerrar como falsa alarma" : "Marcar resuelto"}</button><button type="button" onClick={() => setClosing(null)}>Cancelar</button></div>
                </form> : <div className="sci-actions">
                  {inc.status === "open" && <button type="button" className="primary" onClick={() => apply(s => { s.centers[inst.id].transition(inc.id, "acknowledged", { by: "Central (demo)" }); return `${inc.id} reconocido.`; })}>Reconocer</button>}
                  <button type="button" onClick={() => setClosing({ id: inc.id, to: "false_alarm", note: "" })}>Falsa alarma</button>
                  <button type="button" onClick={() => setClosing({ id: inc.id, to: "resolved", note: "" })}>Resuelto</button>
                </div>}
              </article>))}
            {closed.length > 0 && <><h3>Cerradas</h3><ul className="sci-log">{closed.map(i => <li key={i.id}><small>{i.id} · {i.title} · {STATUS_LABELS[i.status as keyof typeof STATUS_LABELS]}</small></li>)}</ul></>}
          </div>
          <div className="scc-card">
            <h2>Bitácora</h2>
            <ul className="sci-log">{inst.log.slice(0, 30).map((l, k) => <li key={k}><small>{fmt(l.ts)}</small> {l.text}</li>)}</ul>
            {inst.log.length === 0 && <p className="muted small">Sin eventos todavía. Arma la alarma y simula un sensor o una cámara.</p>}
          </div>
        </aside>
      </div>
      <p className="scc-foot muted small">Demo con datos ficticios. Próxima fase (con autorización): conexión real a cámaras ONVIF/RTSP y paneles de alarma, y guardar los clientes en el CRM.</p>
    </main>
  );
}
