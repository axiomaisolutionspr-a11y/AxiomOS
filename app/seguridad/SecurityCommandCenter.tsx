"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { normalize } from "../lib/security/adapters.mjs";
import {
  createCommandCenter, recommendDispatch, zoneAt, axiraIncidentMessage, shiftReport, missedCheckpoints,
  PRIORITIES, STATUS_LABELS, TRANSITIONS,
} from "../lib/security/engine.mjs";
import { createRobot, assignMission, tick, respondTo, simulatedDetection } from "../lib/security/robots.mjs";
import { DEMO_SITE, DEMO_DEVICES, DEMO_GUARDS, DEMO_TOUR, DEMO_SCRIPT, PATROL_ROUTE } from "../lib/security/demo-site.mjs";

type Zone = { name: string; restricted: boolean; x: number; y: number; w: number; h: number };
type Incident = {
  id: string; priority: "P1" | "P2" | "P3" | "P4"; title: string; status: keyof typeof STATUS_LABELS;
  zoneId: string; zoneName: string; openedAt: string; ackDueAt: string; eventIds: string[]; sop: string[];
  assignee: { id: string; name: string } | null; timeline: { at: string; kind: string; text: string }[];
};
type SecEvent = { id: string; ts: string; type: string; label: string; deviceId: string; zoneId: string; source: string; severity: number; confidence: number | null };
type Guard = (typeof DEMO_GUARDS)[number];

// Lunes 7 de diciembre de 2026, 11:00 p. m. hora de Puerto Rico.
const START = Date.parse("2026-12-08T03:00:00.000Z");
const TZ = DEMO_SITE.tz;
const zones = DEMO_SITE.zones as Record<string, Zone>;
const hhmmss = (ms: number) => new Intl.DateTimeFormat("es-PR", { timeZone: TZ, hour: "numeric", minute: "2-digit", second: "2-digit" }).format(new Date(ms));
// La ronda empezó a las 10:05 p. m.: el punto de Recepción se atrasa a los ~10 min de demo.
const TOUR = { ...DEMO_TOUR, startedAt: new Date(START - 55 * 60000).toISOString() };
const SCRIPT = DEMO_SCRIPT as [number, string, object][];
const canGo = (from: string, to: string) => (TRANSITIONS as Record<string, readonly string[]>)[from].includes(to);
type DispatchOption = { assetId: string; name: string; kind: string; meters: number; etaSeconds: number };
const ROBOT_STATUS: Record<string, string> = { idle: "en base", patrolling: "patrullando", responding: "en camino", on_scene: "en escena", returning: "volviendo", charging: "cargando", offline: "desconectado" };
const ACTIVE = (i: Incident) => !["resolved", "false_alarm"].includes(i.status);

function build() {
  const cc = createCommandCenter(DEMO_SITE);
  const robot = createRobot({ id: "robot-1", name: "Centinela 1 (sim)", dock: { x: 100, y: 110 }, speed: 1.5, battery: 0.82 });
  assignMission(robot, { id: "patrulla-noche", waypoints: PATROL_ROUTE, loop: true });
  const guards: Guard[] = DEMO_GUARDS.map((g) => ({ ...g }));
  return { cc, robot, guards, scriptIndex: 0, scans: [] as { checkpointId: string; ts: string }[] };
}

export default function SecurityCommandCenter() {
  const [sim, setSim] = useState(build);
  const [now, setNow] = useState(START);
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState(4);
  const [selected, setSelected] = useState<string | null>(null);
  const [audience, setAudience] = useState<"operador" | "cliente">("operador");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [, force] = useState(0);
  const rerender = () => force((n) => n + 1);

  const ingest = useCallback((source: string, payload: object, ts: number) => {
    const ev = normalize(source, { ...payload, ts: new Date(ts).toISOString(), utcTime: new Date(ts).toISOString() }, DEMO_DEVICES);
    const r = sim.cc.ingest(ev);
    if (r.action === "created" && r.incident) { const id = r.incident.id as string; setSelected((cur) => cur ?? id); }
    return r;
  }, [sim]);

  // Reloj de la simulación: cada 250 ms reales avanza 0.25 s × velocidad.
  // El estado vive en refs; setNow solo redibuja (sin efectos dentro del updater).
  const nowRef = useRef(START);
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const next = nowRef.current + 250 * speed;
      nowRef.current = next;
      const s = sim;
      const elapsed = (next - START) / 1000;
      while (s.scriptIndex < SCRIPT.length && SCRIPT[s.scriptIndex][0] <= elapsed) {
        const [sec, source, payload] = SCRIPT[s.scriptIndex++];
        const p = payload as { after?: object };
        const ts = START + (sec as number) * 1000;
        ingest(source as string, p.after ? { ...p, after: { ...p.after, start_time: ts / 1000 } } : p, ts);
      }
      const wasResponding = s.robot.status === "responding";
      for (const msg of tick(s.robot, (250 * speed) / 1000, new Date(next).toISOString())) {
        if (msg.kind !== "telemetry") ingest("robot", msg, next);
      }
      if (wasResponding && s.robot.status === "on_scene") {
        // Al llegar, el robot "ve" a la persona (solo en la simulación).
        const det = simulatedDetection(s.robot, { person: true, confidence: 0.87, ts: new Date(next).toISOString(), zoneId: zoneAt(DEMO_SITE, s.robot.x, s.robot.y) ?? undefined });
        if (det) ingest("robot", det, next);
      }
      setNow(next);
    }, 250);
    return () => clearInterval(id);
  }, [running, speed, ingest, sim]);

  const { cc, robot, guards } = sim;
  const queue: Incident[] = cc.queue();
  const all: Incident[] = cc.state.incidents;
  const current = all.find((i) => i.id === selected) ?? queue[0] ?? null;
  const events: SecEvent[] = [...cc.state.events].reverse().slice(0, 14);
  const hotZones = new Map(queue.map((i) => [i.zoneId, i.priority]));
  const nowIso = new Date(now).toISOString();
  const overdue = new Set(cc.overdue(nowIso).map((i: Incident) => i.id));
  const assets = useMemo(() => [{ ...robot, kind: "robot" }, ...guards], [robot, guards, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const options: DispatchOption[] = current && ACTIVE(current) ? recommendDispatch(current, zones[current.zoneId], assets) : [];
  const missed = missedCheckpoints(TOUR, sim.scans, nowIso);

  function act(to: string, extra: Record<string, unknown> = {}) {
    if (!current) return;
    setError("");
    try {
      cc.transition(current.id, to, { at: nowIso, by: "Operador demo", reason: note || undefined, ...extra });
      if (to === "resolved" || to === "false_alarm") {
        setNote("");
        const g = guards.find((x) => x.id === current.assignee?.id);
        if (g) g.status = "available";
        if (current.assignee?.id === robot.id) assignMission(robot, { id: "patrulla-noche", waypoints: PATROL_ROUTE, loop: true });
      }
      rerender();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function dispatch(assetId: string) {
    if (!current) return;
    const zone = zones[current.zoneId];
    try {
      if (assetId === robot.id) respondTo(robot, zone, current.id);
      else {
        const g = guards.find((x) => x.id === assetId)!;
        g.status = "busy"; g.x = zone.x; g.y = zone.y; // simplificación: el guardia aparece en la zona
      }
      const a = assets.find((x) => x.id === assetId)!;
      act("dispatched", { assignee: { id: a.id, name: a.name } });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function reset() {
    setSim(build());
    nowRef.current = START;
    setNow(START); setSelected(null); setNote(""); setError(""); setRunning(true);
  }

  function scanCheckpoint(id: string) {
    sim.scans.push({ checkpointId: id, ts: nowIso });
    ingest("guard", { kind: "scan", checkpointId: id, guardId: "g-1" }, now);
    rerender();
  }

  const elapsed = Math.round((now - START) / 1000);
  const report = shiftReport(cc, { from: new Date(START).toISOString(), to: new Date(now + 1000).toISOString(), tz: TZ });

  return (
    <main className="scc">
      <header className="scc-top">
        <div>
          <p className="scc-eyebrow">AxiomAI Security · Command Center · DEMO</p>
          <h1>{DEMO_SITE.name}</h1>
          <p className="scc-sub">Datos ficticios. Sin cámaras, robots ni guardias reales: todo es una simulación.</p>
          <p className="scc-sub"><a href="/seguridad/instalaciones" style={{ color: "var(--accent)" }}>Cámaras y alarma de tus clientes →</a></p>
        </div>
        <div className="scc-clock" aria-live="off">
          <strong>{hhmmss(now)}</strong>
          <span>+{elapsed}s · {speed}×</span>
          <div className="scc-ctrl">
            <button onClick={() => setRunning((r) => !r)}>{running ? "Pausar" : "Seguir"}</button>
            {[1, 4, 10].map((v) => <button key={v} className={speed === v ? "on" : ""} onClick={() => setSpeed(v)}>{v}×</button>)}
            <button onClick={reset}>Reiniciar</button>
          </div>
        </div>
      </header>

      <section className="scc-kpis">
        <Kpi label="Incidentes abiertos" value={queue.length} tone={queue.some((i) => i.priority === "P1") ? "p1" : undefined} />
        <Kpi label="Sin reconocer a tiempo" value={overdue.size} tone={overdue.size ? "p1" : undefined} />
        <Kpi label="Eventos recibidos" value={cc.state.events.length} />
        <Kpi label={`Robot · ${ROBOT_STATUS[robot.status] ?? robot.status}`} value={`${Math.round(robot.battery * 100)} %`} tone={robot.battery < 0.25 ? "p2" : undefined} />
        <Kpi label="Rondas atrasadas" value={missed.length} tone={missed.length ? "p3" : undefined} />
      </section>

      <div className="scc-grid">
        <section className="scc-card scc-map">
          <h2>Plano del sitio</h2>
          <svg viewBox={`-5 -5 ${DEMO_SITE.width + 10} ${DEMO_SITE.height + 10}`} role="img" aria-label="Plano del sitio con zonas, robot y guardias">
            {Object.entries(zones).map(([id, z]) => {
              const p = hotZones.get(id);
              return (
                <g key={id}>
                  <rect x={z.x - z.w / 2} y={z.y - z.h / 2} width={z.w} height={z.h} rx={2} className={`zone ${p ? `hot-${p}` : ""} ${z.restricted ? "restricted" : ""}`} />
                  <text x={z.x} y={z.y - z.h / 2 + 5} className="zone-label">{z.name}</text>
                </g>
              );
            })}
            {Object.entries(DEMO_DEVICES).filter(([, d]) => d.kind !== "robot").map(([id, d]) => {
              const z = zones[d.zoneId];
              const n = Object.keys(DEMO_DEVICES).filter((k) => DEMO_DEVICES[k as keyof typeof DEMO_DEVICES].zoneId === d.zoneId).indexOf(id);
              return <circle key={id} cx={z.x - z.w / 2 + 4 + n * 4} cy={z.y + z.h / 2 - 4} r={1.3} className={`dev dev-${d.kind}`}><title>{d.name}</title></circle>;
            })}
            {guards.map((g) => <g key={g.id}><circle cx={g.x} cy={g.y} r={2.6} className={`guard ${g.status}`} /><text x={g.x + 4} y={g.y + 1} className="asset-label">{g.name.split(" ")[1]}</text></g>)}
            <g>
              <circle cx={robot.x} cy={robot.y} r={3.4} className={`robot ${robot.status}`} />
              <text x={robot.x + 5} y={robot.y + 1} className="asset-label">Centinela</text>
            </g>
          </svg>
          <p className="scc-legend"><i className="lg-robot" /> Robot <i className="lg-guard" /> Guardia <i className="lg-hot" /> Zona con incidente · borde punteado = zona restringida</p>
        </section>

        <section className="scc-card scc-queue">
          <h2>Cola de incidentes</h2>
          {all.length === 0 && <p className="muted">Sin incidentes todavía. La simulación manda eventos en los próximos segundos…</p>}
          <ul>
            {[...queue, ...all.filter((i) => !ACTIVE(i))].map((i) => {
              const left = Math.round((Date.parse(i.ackDueAt) - now) / 1000);
              return (
                <li key={i.id}>
                  <button className={`inc ${current?.id === i.id ? "sel" : ""} ${ACTIVE(i) ? "" : "closed"}`} onClick={() => setSelected(i.id)}>
                    <span className={`pri ${i.priority}`}>{i.priority}</span>
                    <span className="inc-main"><b>{i.title}</b><small>{i.zoneName} · {i.id} · {STATUS_LABELS[i.status]}</small></span>
                    {i.status === "open" && <span className={`sla ${left < 0 ? "late" : ""}`}>{left < 0 ? `+${-left}s tarde` : `${left}s`}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="scc-card scc-detail">
          <h2>Incidente</h2>
          {!current ? <p className="muted">Selecciona un incidente.</p> : (
            <>
              <div className="det-head">
                <span className={`pri ${current.priority}`}>{current.priority}</span>
                <div><b>{current.title}</b><small>{current.zoneName} · {PRIORITIES[current.priority].label} · {STATUS_LABELS[current.status]}{current.assignee ? ` · ${current.assignee.name}` : ""}</small></div>
              </div>
              <ol className="sop">{current.sop.map((s) => <li key={s}>{s}</li>)}</ol>
              {ACTIVE(current) && (
                <div className="actions">
                  {canGo(current.status, "acknowledged") && <button className="primary" onClick={() => act("acknowledged")}>Reconocer</button>}
                  {canGo(current.status, "dispatched") && options.slice(0, 3).map((o) => (
                    <button key={o.assetId} onClick={() => dispatch(o.assetId)}>Enviar {o.kind === "robot" ? "robot" : "guardia"}: {o.name.replace(" (demo)", "").replace(" (sim)", "")} · ~{o.etaSeconds}s</button>
                  ))}
                  {canGo(current.status, "on_scene") && <button onClick={() => act("on_scene")}>Marcar en escena</button>}
                  <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nota para cerrar (obligatoria)" aria-label="Nota para cerrar" />
                  {canGo(current.status, "resolved") && <button onClick={() => act("resolved")}>Resolver</button>}
                  {canGo(current.status, "false_alarm") && <button onClick={() => act("false_alarm")}>Falsa alarma</button>}
                </div>
              )}
              {error && <p className="err" role="alert">{error}</p>}
              <h3>Bitácora</h3>
              <ul className="timeline">{[...current.timeline].reverse().map((t, n) => <li key={n}><time>{hhmmss(Date.parse(t.at))}</time> {t.text}</li>)}</ul>
            </>
          )}
        </section>

        <section className="scc-card scc-axira">
          <h2>Axira</h2>
          <div className="seg">
            <button className={audience === "operador" ? "on" : ""} onClick={() => setAudience("operador")}>Para el operador</button>
            <button className={audience === "cliente" ? "on" : ""} onClick={() => setAudience("cliente")}>Para el cliente</button>
          </div>
          <pre className="bubble">{current ? axiraIncidentMessage(current, { tz: TZ, audience }) : "Axira resume aquí cada incidente."}</pre>
          <p className="muted small">En la demo el mensaje no se envía. En producción saldría por WhatsApp o llamada con la aprobación del operador.</p>
          <h3>Reporte de turno</h3>
          <pre className="report">{report}</pre>
        </section>

        <section className="scc-card scc-feed">
          <h2>Eventos en vivo</h2>
          <ul>{events.map((e) => (
            <li key={e.id} className={`sev-${e.severity}`}>
              <time>{hhmmss(Date.parse(e.ts))}</time>
              <span className="src">{e.source}</span>
              <span>{e.label}</span>
              <small>{zones[e.zoneId]?.name ?? e.zoneId} · {e.deviceId}{e.confidence !== null ? ` · ${Math.round(e.confidence * 100)}%` : ""}</small>
            </li>
          ))}</ul>
        </section>

        <section className="scc-card scc-tour">
          <h2>Ronda de guardias</h2>
          <ul>{TOUR.checkpoints.map((cp) => {
            const late = missed.find((m: { checkpointId: string; lateByMinutes: number }) => m.checkpointId === cp.id);
            return (
              <li key={cp.id}>
                <span className={late ? "late" : "ok"}>{late ? `Atrasado ${late.lateByMinutes} min` : "Al día"}</span>
                <b>{cp.name}</b><small>cada {cp.everyMinutes} min</small>
                <button onClick={() => scanCheckpoint(cp.id)}>Marcar (QR)</button>
              </li>
            );
          })}</ul>
        </section>
      </div>
      <footer className="scc-foot">Prototipo de AxiomAI Solutions. Las integraciones reales (cámaras ONVIF/Frigate, control de acceso, robots) entran por los mismos adaptadores que usa esta demo.</footer>
    </main>
  );
}

function Kpi({ label, value, tone }: { label: string; value: number | string; tone?: string }) {
  return <div className={`kpi ${tone ?? ""}`}><span>{label}</span><b>{value}</b></div>;
}
