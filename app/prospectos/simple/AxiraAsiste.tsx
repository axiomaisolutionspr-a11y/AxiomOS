"use client";
import { useEffect, useRef, useState } from "react";
import type { Contact } from "../../lib/crm/model";
import {
  addAsisteKnowledge, askAxira, askBusiness, discardAsisteDraft, getAsisteHistory, getAsisteMemory, getAttentionCenter,
  previewAsisteSend, reviewAsisteItem, saveAsisteCorrection, saveAsisteDraft, sendAsisteDraft, type AskResult,
} from "./asiste-actions";
import { chatKey, clearChat, demoAdvice, loadChat, saveChat } from "../../lib/axira-asiste/chat-memory.mjs";

export type AsisteTarget =
  | { scope: "cliente"; contact: Contact; selectedIds?: string[]; task?: "consulta" | "revision" }
  | { scope: "general"; tab?: "centro" | "preguntar" | "memoria" };

type Advice = Extract<AskResult, { ok: true }>["advice"];
type Answer = { question: string; advice: Advice; refs: Record<string, string>; consultationId: string; cached: boolean; injection: boolean };
type Preview = { draftId: string; recipient: string; phone: string; channel: string; text: string; previewHash: string; canSend: boolean; warnings: string[] };
type Case = { contactId: string; name: string; kind: string; priority: "critica" | "alta" | "media" | "baja"; reason: string; action: string; evidence: { messageId: string; text: string } | null };

const PRIORITY: Record<string, string> = { critica: "Crítica", alta: "Alta", media: "Media", baja: "Baja" };
const CLIENT_SUGGESTIONS = ["¿Qué debo contestarle?", "Analiza toda esta conversación.", "¿Está interesado de verdad?", "¿Qué podemos hacer para cerrar la venta?", "¿Qué información nos falta?", "¿Por qué dejó de contestar?", "Redacta un seguimiento profesional.", "Contéstale de una manera más humana.", "¿Conviene escribirle hoy o esperar?", "Revisa si cometimos algún error."];
const GENERAL_SUGGESTIONS = ["¿A quién debemos darle seguimiento hoy?", "¿Qué ventas estamos cerca de cerrar?", "¿Qué clientes están esperando por nosotros?", "¿Qué errores estamos cometiendo al atender clientes?", "¿Cuáles son las objeciones más frecuentes?", "Prepara un resumen de mi actividad comercial."];
const REWRITE: Array<[string, string]> = [["Más humana", "Reescribe este borrador para que suene más humano y cercano, sin prometer nada nuevo"], ["Más corta", "Reescribe este borrador más corto, manteniendo lo esencial"], ["Más profesional", "Reescribe este borrador con un tono más profesional"], ["Otro enfoque", "Propón este mensaje con un enfoque comercial diferente"]];

export default function AxiraAsiste({ target, mode, onClose, onOpenContact, onScheduleFollowUp }: {
  target: AsisteTarget; mode: "live" | "demo"; onClose: () => void;
  onOpenContact: (id: string) => void; onScheduleFollowUp: () => void;
}) {
  const isClient = target.scope === "cliente";
  const contact = isClient ? target.contact : null;
  const [tab, setTab] = useState<"centro" | "preguntar" | "memoria">(isClient ? "preguntar" : target.tab ?? "centro");
  const [question, setQuestion] = useState("");
  const [askMode, setAskMode] = useState<"consulta" | "redaccion">("consulta");
  const [selected, setSelected] = useState<string[]>(isClient ? target.selectedIds ?? [] : []);
  const storeKey = chatKey(target);
  const storage = typeof window === "undefined" ? null : window.sessionStorage;
  // La conversación sigue ahí al cerrar, minimizar o volver a este cliente (solo en esta pestaña).
  const [answers, setAnswers] = useState<Answer[]>(() => loadChat(storage, storeKey) as Answer[]);
  const [minimized, setMinimized] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [history, setHistory] = useState<Array<{ id: string; question: string; resumen: string; at: string }>>([]);
  const [usage, setUsage] = useState<{ used: number; limit: number; enabled: boolean } | null>(null);
  const [role, setRole] = useState("");
  const [cases, setCases] = useState<Case[] | null>(null);
  const [editing, setEditing] = useState<{ key: string; text: string; draftId?: string; consultationId: string } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [correction, setCorrection] = useState<{ note: string; scope: "cliente" | "general" } | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const demo = mode === "demo";
  const prospectId = contact?.id ?? null;

  useEffect(() => { panelRef.current?.focus(); }, []);
  useEffect(() => {
    if (demo) return;
    getAsisteHistory(prospectId).then(r => { if (r.ok) { setHistory(r.items); setUsage(r.usage); setRole(r.role); } else setNotice(r.error); }).catch(() => {});
  }, [prospectId, demo]);
  useEffect(() => {
    if (demo || isClient || tab !== "centro" || cases) return;
    getAttentionCenter().then(r => { if (r.ok) setCases(r.cases as Case[]); else setNotice(r.error); }).catch(() => setNotice("No se pudo cargar el Centro de Atención."));
  }, [tab, isClient, demo, cases]);
  useEffect(() => {
    // Revisión directa desde un mensaje: se pide al abrir.
    if (isClient && target.task === "revision" && target.selectedIds?.length && !demo) void ask("Revisa esta respuesta de la empresa: ¿fue correcta y qué conviene enviar ahora?", "revision");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { saveChat(storage, storeKey, answers); }, [storage, storeKey, answers]);
  useEffect(() => {
    // Escape minimiza solo si estás escribiendo en el panel; el resto del CRM sigue funcionando normal.
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && panelRef.current?.contains(document.activeElement)) setMinimized(true); };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, []);
  function newConversation() { clearChat(storage, storeKey); setAnswers([]); setNotice(""); setEditing(null); setPreview(null); }
  function revealLast() { requestAnimationFrame(() => { const all = panelRef.current?.querySelectorAll(".asiste-answer"); all?.[all.length - 1]?.scrollIntoView({ behavior: "smooth", block: "start" }); }); }

  async function ask(text: string, task: "consulta" | "revision" = "consulta", modeOverride?: "consulta" | "redaccion", opts: { reveal?: boolean } = {}) {
    const q = text.trim();
    if (!q || busy) return null;
    if (demo) {
      setAnswers(a => [...a, { question: q, advice: demoAdvice(q, contact?.name) as Advice, refs: {}, consultationId: `demo-${Date.now()}`, cached: false, injection: false }]);
      setQuestion(""); setNotice("Demo: respuesta de ejemplo. En el CRM real Axira analiza tus datos."); revealLast(); return null;
    }
    setBusy(true); setNotice("");
    try {
      const r = isClient && prospectId
        ? await askAxira({ prospectId, question: q, mode: modeOverride ?? askMode, selectedIds: selected, task })
        : await askBusiness(q);
      if (!r.ok) { setNotice(r.error); return null; }
      setAnswers(a => [...a, { question: q, advice: r.advice, refs: r.refs, consultationId: r.consultationId, cached: r.cached, injection: r.injection }]);
      if (r.warning) setNotice(r.warning);
      setQuestion("");
      setUsage(u => (u && !r.cached ? { ...u, used: u.used + 1 } : u));
      // Como un chat: la respuesta nueva queda abajo y se lleva la vista hasta ella.
      if (opts.reveal !== false) revealLast();
      return r;
    } catch { setNotice("No se pudo completar la consulta. Intenta otra vez."); return null; }
    finally { setBusy(false); }
  }

  // "Más corta", "Más humana", etc.: el texto nuevo reemplaza el del editor (antes quedaba escondido detrás).
  async function rewrite(instruction: string) {
    if (!editing) return;
    const r = await ask(instruction, "consulta", "redaccion", { reveal: false });
    const text = r?.advice.borradores?.[0]?.texto?.trim();
    if (!r || !text) { if (r) setNotice("Axira no propuso otro texto. Puedes editarlo a mano."); return; }
    setEditing(e => (e ? { ...e, text: text.slice(0, 1000), consultationId: r.consultationId } : e));
    setNotice("Texto actualizado en el editor. Revísalo antes de enviarlo.");
  }

  async function saveDraft(): Promise<string | null> {
    if (!editing || !prospectId) return null;
    const r = await saveAsisteDraft({ prospectId, consultationId: editing.consultationId, draftId: editing.draftId, text: editing.text });
    if (!r.ok) { setNotice(r.error); return null; }
    setEditing(e => (e ? { ...e, draftId: r.draftId } : e));
    return r.draftId;
  }

  async function openPreview() {
    if (!editing) return;
    setBusy(true); setNotice("");
    try {
      const id = await saveDraft();
      if (!id) return;
      const r = await previewAsisteSend(id);
      if (!r.ok) { setNotice(r.error); return; }
      setPreview(r.preview);
    } finally { setBusy(false); }
  }

  async function confirmSend() {
    if (!preview) return;
    setBusy(true); setNotice("");
    try {
      const r = await sendAsisteDraft({ draftId: preview.draftId, text: preview.text, previewHash: preview.previewHash });
      if (!r.ok) { setNotice(r.error); return; }
      setNotice(r.status); setPreview(null); setEditing(null);
    } catch { setNotice("No pudimos confirmar el envío. Revisa la conversación antes de intentar otra vez."); }
    finally { setBusy(false); }
  }

  async function discard() {
    if (editing?.draftId) { const r = await discardAsisteDraft(editing.draftId); if (!r.ok) setNotice(r.error); }
    setEditing(null); setPreview(null);
  }

  async function sendCorrection(messageRef?: string) {
    if (!correction || !prospectId) return;
    setBusy(true);
    try {
      const r = await saveAsisteCorrection({ prospectId, messageRef, note: correction.note, scope: correction.scope });
      setNotice(r.ok ? (correction.scope === "general" ? "Corrección guardada. Un administrador debe aprobarla antes de que guíe a Axira." : "Corrección guardada para este cliente.") : r.error);
      if (r.ok) setCorrection(null);
    } finally { setBusy(false); }
  }

  const messages = contact ? [...contact.messages].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()) : [];
  const toggle = (id: string) => setSelected(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id].slice(-20)));
  const msgById = (id?: string) => messages.find(m => m.id === id);

  const title = isClient ? `Axira · ${contact!.name}` : "Axira · Negocio";
  // Panel al lado (no bloquea el CRM). Minimizado queda como un botón flotante y no pierde nada.
  return <div className={`asiste-dock${minimized ? " is-min" : ""}`} data-fx-off>
    {minimized && <button type="button" className="asiste-pill" onClick={() => { setMinimized(false); requestAnimationFrame(() => panelRef.current?.querySelector<HTMLTextAreaElement>("#asiste-q")?.focus()); }}
      aria-label={`Abrir ${title}`}><span className={busy ? "asiste-dot busy" : "asiste-dot"} aria-hidden="true" />{busy ? "Axira está pensando…" : title}{!busy && answers.length > 0 && <small> · {answers.length}</small>}</button>}
    <aside className="asiste-panel" role="complementary" aria-labelledby="asiste-title" tabIndex={-1} ref={panelRef} hidden={minimized}>
      <header className="asiste-head">
        <div><span className="asiste-kicker">AXIRA ASISTE · USO INTERNO</span>
          <h2 id="asiste-title">{isClient ? `Consultar con Axira · ${contact!.name}` : "Axira — Centro de Atención Comercial"}</h2>
          <p className="asiste-private">Lo que hablas aquí es privado del equipo. Nada se le envía al cliente sin que lo autorices.</p></div>
        <div className="asiste-head-actions">
          {answers.length > 0 && <button type="button" className="asiste-close" onClick={newConversation} disabled={busy} title="Nueva conversación" aria-label="Nueva conversación">＋</button>}
          <button type="button" className="asiste-close" onClick={() => setMinimized(true)} title="Minimizar: sigue trabajando y vuelve cuando quieras" aria-label="Minimizar Axira Asiste">–</button>
          <button type="button" className="asiste-close" onClick={onClose} disabled={busy} title="Cerrar (la conversación se guarda en esta pestaña)" aria-label="Cerrar Axira Asiste">×</button>
        </div>
      </header>

      {!isClient && <nav className="asiste-tabs" aria-label="Secciones de Axira Asiste">
        {([["centro", "Centro de Atención"], ["preguntar", "Preguntar sobre el negocio"], ...(role === "administrador" || role === "supervisor" ? [["memoria", "Memoria de la empresa"]] : [])] as Array<[typeof tab, string]>)
          .map(([id, label]) => <button key={id} type="button" aria-pressed={tab === id} className={tab === id ? "active" : ""} onClick={() => { setTab(id); setNotice(""); }}>{label}</button>)}
      </nav>}

      {usage && <p className="asiste-usage">{usage.enabled ? `Consultas este mes: ${usage.used} de ${usage.limit || "∞"}` : "Módulo desactivado"}</p>}
      {/* Con el editor abierto el aviso se muestra dentro del editor, que tapa la parte de arriba en el celular. */}
      {!(editing && !preview) && <div className="asiste-notice" role="status" aria-live="polite">{notice}</div>}

      {!isClient && tab === "centro" && <section className="asiste-section" aria-label="Casos que necesitan atención">
        <p className="asiste-help">Detectado automáticamente con reglas (sin costo de IA). Toca un caso para abrir el cliente y consultarlo con Axira.</p>
        {demo ? <p>Disponible en el CRM real.</p> : cases === null ? <p>Buscando casos…</p> : cases.length === 0 ? <p>No hay casos pendientes. 🎉</p> :
          <ul className="asiste-cases">{cases.map(c => <li key={`${c.contactId}-${c.kind}`} className={`prio-${c.priority}`}>
            <span className={`asiste-prio prio-${c.priority}`}>{PRIORITY[c.priority]}</span>
            <strong>{c.name}</strong><p>{c.reason}</p>
            {c.evidence && <blockquote>“{c.evidence.text}”</blockquote>}
            <p className="asiste-action">Acción recomendada: {c.action}</p>
            <button type="button" className="simple-button secondary" onClick={() => onOpenContact(c.contactId)}>Abrir y consultar</button>
          </li>)}</ul>}
      </section>}

      {!isClient && tab === "memoria" && <MemoryPanel demo={demo} onNotice={setNotice} />}

      {(isClient || tab === "preguntar") && <section className="asiste-section">
        {isClient && messages.length > 0 && <details className="asiste-select">
          <summary>{selected.length ? `${selected.length} mensaje(s) seleccionado(s)` : "Seleccionar mensajes (opcional; si no, Axira analiza toda la conversación)"}</summary>
          <ul>{messages.slice(-40).map(m => <li key={m.id}><label><input type="checkbox" checked={selected.includes(m.id)} onChange={() => toggle(m.id)} />
            <span className={m.incoming ? "in" : "out"}>{m.incoming ? "Cliente" : "Empresa"} · {m.channel}</span> {m.text.slice(0, 140)}</label></li>)}</ul>
          {selected.length > 0 && <button type="button" className="simple-button secondary" onClick={() => setSelected([])}>Quitar selección</button>}
        </details>}

        {answers.map((a, i) => <article className="asiste-answer" key={`${a.consultationId}-${i}`}>
          <header><span className={`asiste-prio prio-${a.advice.prioridad}`}>Prioridad {PRIORITY[a.advice.prioridad]}</span><q>{a.question}</q>{a.cached && <small>(respuesta reciente, sin costo)</small>}</header>
          {a.injection && <p className="asiste-warn">⚠️ Un mensaje del cliente parece intentar darle órdenes a la IA. Axira lo trató como dato, no como instrucción.</p>}
          <p className="asiste-summary">{a.advice.resumen}</p>
          {a.advice.revision && <div className="asiste-review">
            <h3>Revisión de la respuesta {a.advice.revision.correcta ? "✅ correcta" : "❌ mejorable"}</h3>
            <dl><dt>Qué pidió el cliente</dt><dd>{a.advice.revision.pidio}</dd><dt>Qué interpretó Axira</dt><dd>{a.advice.revision.interpreto}</dd>
              <dt>Qué omitió</dt><dd>{a.advice.revision.omitio || "—"}</dd><dt>Riesgo comercial</dt><dd>{a.advice.revision.riesgo || "—"}</dd>
              <dt>Cómo corregir</dt><dd>{a.advice.revision.como_corregir}</dd></dl>
            {a.advice.revision.acciones.length > 0 && <ul>{a.advice.revision.acciones.map(x => <li key={x}>{x}</li>)}</ul>}
            <p className="asiste-help">El mensaje original no se borra ni se cambia. Si hace falta, se envía una aclaración.</p>
            {a.advice.revision.respuesta_recomendada && <DraftCard title="Aclaración recomendada" text={a.advice.revision.respuesta_recomendada} disabled={busy || !isClient}
              onEdit={() => setEditing({ key: `${i}-rev`, text: a.advice.revision!.respuesta_recomendada, consultationId: a.consultationId })} />}
            <button type="button" className="simple-button secondary" onClick={() => setCorrection({ note: "", scope: "cliente" })}>Registrar corrección interna</button>
          </div>}
          {a.advice.hechos.length > 0 && <><h3>Hechos confirmados</h3><ul className="asiste-facts">{a.advice.hechos.map((h, j) => <li key={j}>{h.texto}
            {h.refs.map(r => { const m = msgById(a.refs[r]); const cid = !isClient ? a.refs[r] : null; return <button type="button" key={r} className="asiste-ref" title={m?.text ?? r}
              onClick={() => cid ? onOpenContact(cid) : m && setSelected(s => s.includes(m.id) ? s : [...s, m.id])}>{r}</button>; })}</li>)}</ul></>}
          {a.advice.interpretaciones.length > 0 && <><h3>Interpretación de Axira</h3><ul>{a.advice.interpretaciones.map((x, j) => <li key={j}>{x}</li>)}</ul></>}
          {a.advice.recomendaciones.length > 0 && <><h3>Recomendaciones</h3><ol>{a.advice.recomendaciones.map((r, j) => <li key={j}><strong>{r.accion}</strong> — {r.motivo}</li>)}</ol></>}
          {a.advice.no_verificable.length > 0 && <div className="asiste-unverified"><h3>No se puede verificar</h3><ul>{a.advice.no_verificable.map((x, j) => <li key={j}>{x}</li>)}</ul></div>}
          {a.advice.alertas.length > 0 && <div className="asiste-warn"><h3>Alertas</h3><ul>{a.advice.alertas.map((x, j) => <li key={j}>{x}</li>)}</ul></div>}
          {isClient && a.advice.borradores.map((b, j) => <DraftCard key={j} title={`Borrador · ${b.enfoque}`} text={b.texto} disabled={busy}
            onEdit={() => setEditing({ key: `${i}-${j}`, text: b.texto, consultationId: a.consultationId })} />)}
        </article>)}

        {answers.length === 0 ? <div className="asiste-chips">{(isClient ? CLIENT_SUGGESTIONS : GENERAL_SUGGESTIONS).map(s => <button key={s} type="button" disabled={busy} onClick={() => void ask(s)}>{s}</button>)}</div>
          : <details className="asiste-more"><summary>Sugerencias</summary><div className="asiste-chips">{(isClient ? CLIENT_SUGGESTIONS : GENERAL_SUGGESTIONS).map(s => <button key={s} type="button" disabled={busy} onClick={() => void ask(s)}>{s}</button>)}</div></details>}
        <form className="asiste-ask asiste-composer" onSubmit={e => { e.preventDefault(); void ask(question); }}>
          <label htmlFor="asiste-q">{isClient ? "¿Qué quieres saber o que Axira prepare?" : "Pregúntale a Axira sobre tu negocio"}</label>
          <textarea id="asiste-q" rows={3} maxLength={1500} value={question} onChange={e => setQuestion(e.target.value)} placeholder={isClient ? "Ej.: No me convence cómo contestaste. ¿Qué le podemos decir ahora?" : "Ej.: ¿A quién debemos darle seguimiento hoy?"}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(question); } }} />
          <small className="asiste-hint">Enter envía · Shift+Enter nueva línea · puedes minimizar y seguir trabajando mientras Axira piensa.</small>
          {isClient && <div className="asiste-modes" role="radiogroup" aria-label="Modo">
            <label><input type="radio" name="asiste-mode" checked={askMode === "consulta"} onChange={() => setAskMode("consulta")} /> Consulta <small>(analiza y recomienda)</small></label>
            <label><input type="radio" name="asiste-mode" checked={askMode === "redaccion"} onChange={() => setAskMode("redaccion")} /> Redacción <small>(prepara respuestas)</small></label>
          </div>}
          <div className="simple-actions">
            <button type="submit" className="simple-button primary" disabled={busy || !question.trim()}>{busy ? "Axira está analizando…" : "Consultar con Axira"}</button>
            {isClient && selected.some(id => !msgById(id)?.incoming) && <button type="button" className="simple-button secondary" disabled={busy} onClick={() => void ask("Revisa esta respuesta de la empresa: ¿fue correcta y qué conviene enviar ahora?", "revision")}>Revisar respuesta de Axira</button>}
          </div>
        </form>
        {history.length > 0 && <details className="asiste-history"><summary>Consultas anteriores ({history.length})</summary>
          <ul>{history.map(h => <li key={h.id}><small>{new Date(h.at).toLocaleString("es-PR", { timeZone: "America/Puerto_Rico", dateStyle: "short", timeStyle: "short" })}</small> <strong>{h.question}</strong><p>{h.resumen}</p></li>)}</ul></details>}
      </section>}

      {editing && !preview && <div className="asiste-editor" role="group" aria-label="Editar respuesta">
        <h3>Respuesta para {contact?.name}</h3>
        <div className="asiste-notice" role="status" aria-live="polite">{notice}</div>
        <textarea rows={6} maxLength={1000} value={editing.text} onChange={e => setEditing({ ...editing, text: e.target.value })} aria-label="Texto de la respuesta" />
        <small>{editing.text.length}/1000 · Puedes editarla libremente. Cualquier cambio exige volver a autorizar.</small>
        <div className="asiste-rewrite">{REWRITE.map(([label, instr]) => <button key={label} type="button" disabled={busy}
          onClick={() => void rewrite(`${instr}:\n"""${editing.text}"""`)}>{label}</button>)}
          <button type="button" disabled={busy} onClick={() => void rewrite("Regenera la respuesta para el cliente con otra redacción.")}>Regenerar</button></div>
        <div className="simple-actions">
          <button type="button" className="simple-button primary" disabled={busy || !editing.text.trim()} onClick={() => void openPreview()}>Revisar y enviar…</button>
          <button type="button" className="simple-button secondary" disabled={busy || !editing.text.trim()} onClick={async () => { setBusy(true); const id = await saveDraft(); setBusy(false); if (id) setNotice("Borrador guardado. No se envió nada."); }}>Guardar borrador</button>
          <button type="button" className="simple-button secondary" disabled={busy} onClick={() => { setMinimized(true); onScheduleFollowUp(); }}>Programar seguimiento</button>
          <button type="button" className="simple-button danger-outline" disabled={busy} onClick={() => void discard()}>Descartar</button>
        </div>
      </div>}

      {preview && <div className="asiste-confirm" role="alertdialog" aria-labelledby="asiste-confirm-title">
        <h3 id="asiste-confirm-title">Confirmar envío</h3>
        <dl><dt>Destinatario</dt><dd>{preview.recipient}{preview.phone ? ` · ${preview.phone}` : ""}</dd><dt>Canal</dt><dd>{preview.channel}</dd>
          <dt>Mensaje exacto que recibirá</dt><dd><pre>{preview.text}</pre></dd><dt>Archivos o enlaces</dt><dd>{/https?:\/\//.test(preview.text) ? "Incluye enlace(s) en el texto" : "Ninguno"}</dd></dl>
        {preview.warnings.length > 0 && <ul className="asiste-warn">{preview.warnings.map(w => <li key={w}>{w}</li>)}</ul>}
        <div className="simple-actions">
          <button type="button" className="simple-button primary" disabled={busy || !preview.canSend} onClick={() => void confirmSend()}>{busy ? "Enviando…" : "Autorizo: enviar este mensaje"}</button>
          <button type="button" className="simple-button secondary" disabled={busy} onClick={() => setPreview(null)}>Volver a editar</button>
        </div>
      </div>}

      {correction && <div className="asiste-editor" role="group" aria-label="Corrección interna">
        <h3>Corrección interna</h3>
        <textarea rows={3} maxLength={2000} value={correction.note} onChange={e => setCorrection({ ...correction, note: e.target.value })} placeholder="Ej.: No decir que tenemos app móvil; todavía no está disponible." />
        <label><input type="radio" checked={correction.scope === "cliente"} onChange={() => setCorrection({ ...correction, scope: "cliente" })} /> Solo para este cliente</label>
        <label><input type="radio" checked={correction.scope === "general"} onChange={() => setCorrection({ ...correction, scope: "general" })} /> General (requiere aprobación de un administrador)</label>
        <div className="simple-actions"><button type="button" className="simple-button primary" disabled={busy || !correction.note.trim()} onClick={() => void sendCorrection(selected[0])}>Guardar corrección</button>
          <button type="button" className="simple-button secondary" onClick={() => setCorrection(null)}>Cancelar</button></div>
      </div>}
    </aside>
  </div>;
}

function DraftCard({ title, text, onEdit, disabled }: { title: string; text: string; onEdit: () => void; disabled?: boolean }) {
  return <div className="asiste-draft"><h3>{title}</h3><p>{text}</p>
    <div className="simple-actions"><button type="button" className="simple-button primary" disabled={disabled} onClick={onEdit}>Usar y editar</button>
      <button type="button" className="simple-button secondary" onClick={() => { void navigator.clipboard?.writeText(text); }}>Copiar</button></div></div>;
}

function MemoryPanel({ demo, onNotice }: { demo: boolean; onNotice: (s: string) => void }) {
  const [data, setData] = useState<{ knowledge: Array<{ id: string; kind: string; title: string; body: string; status: string }>; corrections: Array<{ id: string; note: string; scope: string }> } | null>(null);
  const [form, setForm] = useState({ kind: "servicio", title: "", body: "" });
  const load = () => { getAsisteMemory().then(r => { if (r.ok) setData(r); else onNotice(r.error); }).catch(() => {}); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!demo) load(); }, [demo]);
  if (demo) return <p>Disponible en el CRM real.</p>;
  if (!data) return <p>Cargando…</p>;
  const act = async (type: "knowledge" | "correction", id: string, decision: "aprobar" | "rechazar" | "archivar") => { const r = await reviewAsisteItem({ type, id, decision }); onNotice(r.ok ? "Actualizado." : r.error); load(); };
  return <section className="asiste-section" aria-label="Memoria de la empresa">
    <p className="asiste-help">Solo la información aprobada aquí se usa como fuente de precios, servicios y políticas. Los mensajes de clientes nunca la cambian.</p>
    {data.corrections.length > 0 && <><h3>Correcciones por aprobar</h3><ul className="asiste-cases">{data.corrections.map(c => <li key={c.id}><p>{c.note}</p><small>{c.scope}</small>
      <div className="simple-actions"><button type="button" className="simple-button primary" onClick={() => act("correction", c.id, "aprobar")}>Aprobar</button><button type="button" className="simple-button secondary" onClick={() => act("correction", c.id, "rechazar")}>Rechazar</button></div></li>)}</ul></>}
    <h3>Información aprobada</h3>
    <ul className="asiste-cases">{data.knowledge.length === 0 ? <li>Todavía no hay información. Agrega servicios, precios autorizados y políticas.</li> : data.knowledge.map(k => <li key={k.id}><small>{k.kind} · {k.status}</small><strong>{k.title}</strong><p>{k.body}</p>
      <div className="simple-actions">{k.status !== "aprobada" && <button type="button" className="simple-button primary" onClick={() => act("knowledge", k.id, "aprobar")}>Aprobar</button>}<button type="button" className="simple-button secondary" onClick={() => act("knowledge", k.id, "archivar")}>Archivar</button></div></li>)}</ul>
    <form className="asiste-ask" onSubmit={async e => { e.preventDefault(); const r = await addAsisteKnowledge(form); onNotice(r.ok ? "Guardado y aprobado." : r.error); if (r.ok) { setForm({ kind: form.kind, title: "", body: "" }); load(); } }}>
      <h3>Agregar información</h3>
      <label>Tipo<select value={form.kind} onChange={e => setForm({ ...form, kind: e.target.value })}>{[["servicio", "Servicio"], ["precio", "Precio autorizado"], ["politica", "Política"], ["faq", "Pregunta frecuente"], ["estilo", "Estilo de comunicación"], ["argumento", "Argumento comercial"], ["respuesta_aprobada", "Respuesta aprobada"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <label>Título<input value={form.title} maxLength={200} onChange={e => setForm({ ...form, title: e.target.value })} required /></label>
      <label>Contenido<textarea rows={3} maxLength={4000} value={form.body} onChange={e => setForm({ ...form, body: e.target.value })} required /></label>
      <button type="submit" className="simple-button primary">Guardar</button>
    </form>
  </section>;
}
