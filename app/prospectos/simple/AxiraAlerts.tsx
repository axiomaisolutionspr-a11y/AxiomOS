"use client";
// "Avísame hablando": con el CRM abierto, Axira avisa en voz (y con notificación del navegador si la permites)
// cuando una cita está por empezar, un cliente escribió y espera, vence un seguimiento o llega algo que le pediste recordar.
// También enseña lo que Axira tiene anotado. No le escribe a nadie: solo te avisa a ti.
import { useEffect, useRef, useState } from "react";
import { dueAlerts } from "../../lib/axira-alerts.mjs";
import { pickVoice, speakableText } from "../../lib/axira-voice.mjs";
import { LEAD_CLASSES } from "../../lib/axira-command-ai.mjs";
import { doneAxiraMemory, listAxiraMemory, type MemoryItem } from "./command-ai";

type AlertInput = Parameters<typeof dueAlerts>[0];
const KEY = "axira_avisos_hablados";
// Las correcciones se guardan con una etiqueta técnica; aquí se enseñan en palabras.
const pretty = (t: string) => {
  const c = t.match(/^\[clasificacion:[^\]]+\]\s*([a-z_]+)\s*\(([^)]*)\)/);
  if (c) return `Clasificación: ${c[2] || "contacto"} → ${(LEAD_CLASSES as Record<string, string>)[c[1]] ?? c[1]}`;
  return t.startsWith("Preferencia: ") ? `⚙️ ${t}` : t;
};

export default function AxiraAlerts({ live, source, hidden = false }: { live: boolean; source: () => Omit<AlertInput, "nowMs" | "memory">; hidden?: boolean }) {
  const [on, setOn] = useState(false);
  const [memory, setMemory] = useState<MemoryItem[]>([]);
  const [installed, setInstalled] = useState(true);
  const [last, setLast] = useState("");
  const said = useRef<Set<string>>(new Set());
  const srcRef = useRef(source);
  useEffect(() => { srcRef.current = source; }, [source]);

  useEffect(() => {
    try { setOn(localStorage.getItem(KEY) === "1"); const s = sessionStorage.getItem(`${KEY}:dichos`); if (s) said.current = new Set(JSON.parse(s)); } catch { /* sin almacenamiento */ }
  }, []);

  // Lo anotado se refresca cada 5 minutos (solo en el CRM real).
  useEffect(() => {
    if (!live) return;
    let stop = false;
    const load = () => listAxiraMemory().then((r) => { if (!stop && r.ok) { setMemory(r.items); setInstalled(r.installed); } }).catch(() => {});
    load(); const t = setInterval(load, 5 * 60_000);
    return () => { stop = true; clearInterval(t); };
  }, [live]);

  // Revisa cada minuto qué hay que avisar.
  useEffect(() => {
    if (!on) return;
    const check = () => {
      const alerts = dueAlerts({ ...srcRef.current(), nowMs: Date.now(), memory }).filter((a) => !said.current.has(a.key));
      if (!alerts.length) return;
      alerts.forEach((a) => said.current.add(a.key));
      try { sessionStorage.setItem(`${KEY}:dichos`, JSON.stringify([...said.current].slice(-300))); } catch { /* ignore */ }
      const text = alerts.map((a) => a.text).join(" ");
      setLast(text);
      try { if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification("Axira", { body: text }); } catch { /* ignore */ }
      const synth = window.speechSynthesis;
      if (synth && !synth.speaking) {
        const u = new SpeechSynthesisUtterance(speakableText(text));
        const v = pickVoice(synth.getVoices(), "es") as SpeechSynthesisVoice | null;
        if (v) u.voice = v; u.lang = v?.lang ?? "es-US";
        synth.speak(u);
      }
    };
    check(); const t = setInterval(check, 60_000);
    return () => clearInterval(t);
  }, [on, memory]);

  const toggle = () => {
    const next = !on; setOn(next);
    try { localStorage.setItem(KEY, next ? "1" : "0"); } catch { /* ignore */ }
    if (next) {
      try { if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission(); } catch { /* ignore */ }
      const synth = window.speechSynthesis; // el navegador exige un toque para poder hablar después
      if (synth) { const u = new SpeechSynthesisUtterance("Listo, te aviso hablando."); const v = pickVoice(synth.getVoices(), "es") as SpeechSynthesisVoice | null; if (v) u.voice = v; u.lang = v?.lang ?? "es-US"; synth.speak(u); }
    }
  };

  if (hidden) return null; // sigue avisando aunque estés dentro de un contacto
  return <div className="crm-talk-alerts">
    <button type="button" className={on ? "axira-alert-btn on" : "axira-alert-btn"} aria-pressed={on} onClick={toggle}>
      🔔 Avísame hablando: <strong>{on ? "ENCENDIDO" : "APAGADO"}</strong>
    </button>
    {on && <span className="crm-talk-muted"> Te aviso de citas en 15 min, clientes esperando y seguimientos que vencen, mientras el CRM esté abierto.</span>}
    {last && <p className="crm-talk-muted">Último aviso: {last}</p>}
    {live && <details className="crm-talk-memory">
      <summary>🧠 Lo que Axira recuerda ({memory.length}) · toca «olvidar» para borrar</summary>
      {!installed && <p className="crm-talk-warn">La memoria todavía no está instalada en la base de datos.</p>}
      {installed && !memory.length && <p className="crm-talk-muted">Nada todavía. Dile «acuérdate de…» o «recuérdame…».</p>}
      <ul>{memory.map((m) => <li key={m.id}>• {pretty(m.text)} <button type="button" className="crm-talk-link" onClick={async () => { const r = await doneAxiraMemory(m.id); if (r.ok) setMemory((x) => x.filter((y) => y.id !== m.id)); }}>{m.text.startsWith("[") || m.text.startsWith("Preferencia: ") ? "olvidar" : "hecho"}</button></li>)}</ul>
    </details>}
  </div>;
}
