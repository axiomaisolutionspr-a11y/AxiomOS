"use client";

// Internal calibration panel for the Axira Avatar Engine (protected by the CRM PIN, never shown to clients).

import { useEffect, useRef, useState } from "react";
import AvatarCanvas, { AXIRA_AVATAR, type AvatarHandle } from "../../components/avatar/AvatarCanvas";
import { AutoVoice } from "../../lib/avatar-engine/azure-voice";
import { naturalVoiceStatus, prewarmNaturalVoice } from "../../lib/avatar-engine/kokoro-voice";
import { DEFAULT_PARAMS, clampParams, clearLocalParams, loadManifest, resolveParams, saveLocalParams } from "../../lib/avatar-engine/config";
import type { AvatarManifest, AvatarParams, Lang } from "../../lib/avatar-engine/types";
import AudioStudio, { STUDIO_CSS } from "./AudioStudio";

const PHRASES: Record<Lang, string[]> = {
  es: [
    "Buenos días, mi nombre es Axira.", "Bienvenido a AxiomAI Solutions.", "¿En qué puedo ayudarte hoy?",
    "Podemos automatizar las operaciones de tu negocio.", "Muchísimas gracias por comunicarte con nosotros.",
    "Permíteme verificar esa información.", "Mi mamá me preparó una buena comida.",
    "Pepe pidió papas para preparar un plato.", "Uno, dos, tres, cuatro, cinco.",
  ],
  en: [
    "Hello, my name is Axira.", "Welcome to AxiomAI Solutions.", "How may I help you today?",
    "Thank you for contacting our company.", "Please give me a moment to verify your information.",
  ],
};

type Slider = { key: keyof AvatarParams; label: string; min: number; max: number; step: number; help: string };
const SLIDERS: Slider[] = [
  { key: "intensity", label: "Intensidad de la boca", min: 0.2, max: 1, step: 0.05, help: "Cuánto se nota cada forma de la boca." },
  { key: "maxOpen", label: "Apertura máxima", min: 0.3, max: 1, step: 0.05, help: "Limita la boca más abierta (la “A”)." },
  { key: "attackMs", label: "Suavidad al abrir (ms)", min: 5, max: 200, step: 1, help: "Más alto = abre más lento y suave." },
  { key: "releaseMs", label: "Suavidad al cerrar (ms)", min: 5, max: 300, step: 1, help: "Más alto = cierra más lento." },
  { key: "speechRate", label: "Velocidad de la voz", min: 0.7, max: 1.4, step: 0.02, help: "1 = normal." },
  { key: "avOffsetMs", label: "Retraso boca / voz (ms)", min: -300, max: 300, step: 5, help: "+ = la boca va más tarde que la voz." },
  { key: "headMotion", label: "Movimiento de cabeza", min: 0, max: 1, step: 0.05, help: "Movimiento natural independiente de la voz." },
  { key: "chunkChars", label: "Largo de cada frase (letras)", min: 40, max: 240, step: 5, help: "Frases cortas = se re-sincroniza más seguido." },
  { key: "quality", label: "Calidad (equipos lentos)", min: 0.5, max: 1, step: 0.05, help: "Menos = más liviano." },
];

export default function AvatarLab() {
  const face = useRef<AvatarHandle | null>(null);
  const voice = useRef<AutoVoice | null>(null);
  const [manifest, setManifest] = useState<AvatarManifest | null>(null);
  const [p, setP] = useState<AvatarParams>(DEFAULT_PARAMS);
  const [lang, setLang] = useState<Lang>("es");
  const [text, setText] = useState(PHRASES.es[0]);
  const [stats, setStats] = useState("");
  const [voiceInfo, setVoiceInfo] = useState("");
  const [saved, setSaved] = useState("");
  const [natural, setNatural] = useState("");

  useEffect(() => {
    loadManifest(AXIRA_AVATAR + "manifest.json").then(m => { setManifest(m); setP(resolveParams(m)); }).catch(() => setStats("No se pudo cargar el avatar."));
    const synth = window.speechSynthesis; synth?.getVoices();
    (window as unknown as { __axiraAvatar?: unknown }).__axiraAvatar = face; // internal page: lets QA scripts read stats
  }, []);

  useEffect(() => {
    prewarmNaturalVoice();
    const id = setInterval(() => {
      const n = naturalVoiceStatus();
      setNatural(n.state === "ready" ? `lista (${n.backend === "webgpu" ? "tarjeta gráfica" : "procesador"}, cargó en ${(n.loadMs / 1000).toFixed(1)} s)` : n.state === "loading" ? "cargando… (la primera vez descarga ~120 MB; luego queda guardada)" : n.state === "failed" ? "no disponible en este equipo (se usa la voz del navegador)" : "apagada en este equipo (teléfono o ahorro de datos)");
    }, 700);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      const s = face.current?.stats();
      if (!s) return;
      setStats(`${s.render.fps} FPS · cuadro ${s.render.frameMs} ms · frases ${s.sync.utterances} · palabras sincronizadas ${s.sync.boundaries} · desfase último ${s.sync.lastDriftMs} ms (máx ${s.sync.maxDriftMs}) · velocidad aprendida ${s.sync.learnedSpeed.toFixed(2)}`);
    }, 500);
    return () => clearInterval(id);
  }, []);

  const update = (k: keyof AvatarParams, v: number | boolean) => {
    if (!manifest) return;
    const next = clampParams({ ...p, [k]: v });
    setP(next); saveLocalParams(manifest.id, next); setSaved("Guardado en este navegador");
  };

  const speak = (t = text) => {
    const v = (voice.current ||= new AutoVoice());
    face.current?.stop(); v.cancel();
    v.speak(t, { lang, rate: p.speechRate, chunkChars: p.chunkChars }, {
      onChunkStart: c => { face.current?.setVoice(v.voiceName); face.current?.start(c, lang, p.speechRate); setVoiceInfo(v.voiceName.replace("|", " · ")); },
      onBoundary: i => face.current?.boundary(i),
      onTimedStart: (clock, keys) => { face.current?.startTimed(clock, keys); setVoiceInfo(v.voiceName.replace("|", " · ")); },
      onTimedKeys: keys => face.current?.setTimedKeys(keys),
      onChunkEnd: () => face.current?.end(),
      onDone: () => face.current?.stop(),
    });
  };
  const stop = () => { voice.current?.cancel(); face.current?.stop(); };

  const reset = () => { if (!manifest) return; clearLocalParams(manifest.id); setP(resolveParams(manifest)); setSaved("Valores originales restaurados"); };
  const exportJson = async () => {
    const json = JSON.stringify(p, null, 2);
    try { await navigator.clipboard.writeText(json); setSaved("Copiado. Pégalo en params del manifest para que aplique a todos."); } catch { setSaved(json); }
  };

  return (
    <main className="lab">
      <style>{CSS + STUDIO_CSS}</style>
      <header><h1>Laboratorio del avatar · Axira</h1><p>Uso interno. Los clientes no ven esta página.</p></header>
      <div className="grid">
        <section className="stage">
          <AvatarCanvas ref={face} alt="Axira" className="face" paramsOverride={p} />
          <p className="stats" aria-live="off">{stats}</p>
          {voiceInfo && <p className="stats">Voz: {voiceInfo}</p>}
          <p className="stats">Voz natural AxiomAI (español): {natural}</p>
        </section>
        <section className="ctl">
          <div className="row">
            <button onClick={() => { setLang("es"); setText(PHRASES.es[0]); }} aria-pressed={lang === "es"}>Español</button>
            <button onClick={() => { setLang("en"); setText(PHRASES.en[0]); }} aria-pressed={lang === "en"}>English</button>
          </div>
          <select value={text} onChange={e => setText(e.target.value)}>{PHRASES[lang].map(s => <option key={s}>{s}</option>)}</select>
          <textarea value={text} onChange={e => setText(e.target.value)} rows={2} />
          <div className="row">
            <button className="go" onClick={() => speak()}>▶ Probar frase</button>
            <button onClick={() => speak(PHRASES[lang].join(" "))}>▶ Todas</button>
            <button onClick={stop}>■ Interrumpir</button>
          </div>
          {SLIDERS.map(s => (
            <label key={s.key}>
              <span>{s.label} <b>{String(p[s.key])}</b></span>
              <input type="range" min={s.min} max={s.max} step={s.step} value={Number(p[s.key])} onChange={e => update(s.key, Number(e.target.value))} />
              <small>{s.help}</small>
            </label>
          ))}
          <label className="chk"><input type="checkbox" checked={p.enabled} onChange={e => update("enabled", e.target.checked)} /> Animación activada (apagado = foto fija)</label>
          <label className="chk"><input type="checkbox" checked={p.debug} onChange={e => update("debug", e.target.checked)} /> Mostrar diagnóstico sobre la cara</label>
          <div className="row">
            <button onClick={reset}>Restaurar valores originales</button>
            <button onClick={exportJson}>Copiar configuración</button>
          </div>
          {saved && <p className="saved">{saved}</p>}
        </section>
      </div>
      <AudioStudio params={p} />
    </main>
  );
}

const CSS = `
.lab{min-height:100vh;background:#0b1020;color:#e8ecf8;font:15px/1.4 system-ui,sans-serif;padding:20px}
.lab h1{font-size:20px;margin:0}.lab header p{opacity:.7;margin:4px 0 16px}
.lab .grid{display:grid;grid-template-columns:minmax(260px,420px) 1fr;gap:24px;align-items:start}
@media(max-width:760px){.lab .grid{grid-template-columns:1fr}}
.lab .face{width:100%;height:auto;border-radius:14px;display:block;background:#111}
.lab .stats{font:12px monospace;opacity:.8;margin:6px 0}
.lab .ctl{display:flex;flex-direction:column;gap:10px;max-width:560px}
.lab .row{display:flex;gap:8px;flex-wrap:wrap}
.lab button{background:#1c2541;color:#fff;border:1px solid #33406a;border-radius:8px;padding:8px 12px;cursor:pointer}
.lab button[aria-pressed=true],.lab .go{background:#2f6bff;border-color:#2f6bff}
.lab select,.lab textarea{background:#121a33;color:#fff;border:1px solid #33406a;border-radius:8px;padding:8px;font:inherit}
.lab label{display:flex;flex-direction:column;gap:2px}.lab label small{opacity:.6}
.lab label.chk{flex-direction:row;gap:8px;align-items:center}
.lab input[type=range]{width:100%}.lab .saved{color:#7fffb0}
`;
