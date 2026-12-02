"use client";

// AxiomAI Avatar Studio — real audio section (internal). Import an audio file (and optionally its
// script), the engine aligns the mouth to the real audio, and you can review it side by side with
// the previous method, in slow motion, and export a video.

import { useRef, useState } from "react";
import AvatarCanvas, { type AvatarHandle } from "../../components/avatar/AvatarCanvas";
import { AudioClipVoice, prepareClip, type AlignedClip } from "../../lib/avatar-engine/audio-voice";
import { buildKeyframes, keyframesDuration } from "../../lib/avatar-engine/phonetics.mjs";
import type { AvatarParams, Lang, TimedKeys } from "../../lib/avatar-engine/types";

/** The previous method on the same audio: text-only timeline stretched to the audio length. */
function estimatedKeys(clip: AlignedClip, lang: Lang): TimedKeys {
  const K = buildKeyframes(clip.spoken, lang);
  const speed = keyframesDuration(K) / Math.max(1, clip.buffer.duration * 1000 - 500);
  return K.map(k => ({ ...k, t: 250 + k.t / speed })) as TimedKeys;
}

export default function AudioStudio({ params }: { params: AvatarParams }) {
  const left = useRef<AvatarHandle | null>(null);
  const right = useRef<AvatarHandle | null>(null);
  const voice = useRef<AudioClipVoice | null>(null);
  const [bytes, setBytes] = useState<ArrayBuffer | null>(null);
  const [fileName, setFileName] = useState("");
  const [script, setScript] = useState("");
  const [lang, setLang] = useState<Lang>("es");
  const [clip, setClip] = useState<AlignedClip | null>(null);
  const [info, setInfo] = useState("");
  const [compare, setCompare] = useState(true);
  const [rate, setRate] = useState(1);
  const [busy, setBusy] = useState(false);
  const [video, setVideo] = useState<{ url: string; name: string } | null>(null);

  const v = () => (voice.current ||= new AudioClipVoice());

  const align = async () => {
    if (!bytes) return;
    setBusy(true); setInfo("Alineando…");
    try {
      const c = await prepareClip(v().context(), bytes, script, lang);
      setClip(c);
      const words = c.spoken.split(/\s+/).filter(Boolean).length;
      setInfo(c.mode === "script"
        ? `Alineado en ${c.alignMs} ms · ${c.words.length}/${words} palabras ubicadas en el audio · ${c.islands.length} tramos de voz · ${c.buffer.duration.toFixed(1)} s`
        : `Sin guion: la boca sigue las sílabas del audio (formas aproximadas). Escribe el guion para formas exactas. ${c.buffer.duration.toFixed(1)} s`);
    } catch (e) { setInfo("No se pudo leer el audio: " + String((e as Error)?.message || e)); }
    setBusy(false);
  };

  const play = (r = rate) => {
    if (!clip) return;
    const est = estimatedKeys(clip, lang);
    v().play(clip, {
      onTimedStart: (clock, keys) => { right.current?.startTimed(clock, keys); if (compare && clip.mode === "script") left.current?.startTimed(clock, est); },
      onDone: () => { right.current?.stop(); left.current?.stop(); },
    }, 0, r);
  };
  const stop = () => { v().cancel(); right.current?.stop(); left.current?.stop(); };

  /** Records the new avatar (canvas + the same audio) in the browser. MP4 where supported (Chrome), WebM otherwise. */
  const exportVideo = async () => {
    const canvas = right.current?.canvas();
    if (!clip || !canvas || typeof MediaRecorder === "undefined") { setInfo("Este navegador no puede grabar video. Usa el generador (tools/avatar-video)."); return; }
    const ctx = v().context();
    const dest = ctx.createMediaStreamDestination();
    v().tap = dest;
    const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const type = ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"].find(t => MediaRecorder.isTypeSupported(t)) || "";
    const rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 6_000_000 } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    const ended = new Promise<void>(r => { rec.onstop = () => r(); });
    setBusy(true); setInfo("Grabando… (dura lo mismo que el audio)");
    rec.start(250);
    await v().play(clip, { onTimedStart: (clock, keys) => right.current?.startTimed(clock, keys), onDone: () => right.current?.stop() }, 0, 1);
    await new Promise(r => setTimeout(r, 300));
    rec.stop(); await ended; v().tap = null;
    const ext = (rec.mimeType || type).includes("mp4") ? "mp4" : "webm";
    const blob = new Blob(chunks, { type: rec.mimeType || type });
    if (video) URL.revokeObjectURL(video.url);
    setVideo({ url: URL.createObjectURL(blob), name: (fileName.replace(/\.[^.]+$/, "") || "axira") + "_lipsync." + ext });
    setInfo(`Video listo (${(blob.size / 1e6).toFixed(1)} MB, ${ext.toUpperCase()}). Para 1080p horizontal y vertical con sello y subtítulos usa el generador.`);
    setBusy(false);
  };

  return (
    <section className="studio">
      <h2>Audio real (reloj del audio)</h2>
      <p className="hint">Sube la voz (MP3, WAV, M4A: grabación de Telnyx, locución o voz generada) y, si lo tienes, el guion exacto. La boca se ubica en el audio real: no se adelanta ni se atrasa y se cierra en los silencios.</p>
      <div className="row">
        <input type="file" accept="audio/*,.wav,.mp3,.m4a,.ogg" onChange={async e => { const f = e.target.files?.[0]; if (!f) return; setFileName(f.name); setBytes(await f.arrayBuffer()); setClip(null); setInfo(`${f.name} cargado. Pulsa “Alinear”.`); }} />
        <button onClick={() => setLang("es")} aria-pressed={lang === "es"}>Español</button>
        <button onClick={() => setLang("en")} aria-pressed={lang === "en"}>English</button>
      </div>
      <textarea rows={3} placeholder="Guion exacto de lo que se dice (opcional, recomendado)" value={script} onChange={e => setScript(e.target.value)} />
      <div className="row">
        <button className="go" disabled={!bytes || busy} onClick={align}>Alinear</button>
        <button disabled={!clip || busy} onClick={() => play()}>▶ Reproducir</button>
        <button onClick={stop}>■ Detener</button>
        <label className="chk"><input type="checkbox" checked={compare} onChange={e => setCompare(e.target.checked)} /> Comparar con el método anterior</label>
        <select value={rate} onChange={e => setRate(Number(e.target.value))} aria-label="Velocidad de revisión">
          <option value={1}>Velocidad normal</option><option value={0.5}>Revisión 0.5×</option><option value={0.25}>Revisión 0.25×</option>
        </select>
        <button disabled={!clip || busy} onClick={exportVideo}>Exportar video</button>
      </div>
      {info && <p className="stats">{info}</p>}
      {video && <p><a href={video.url} download={video.name}>Descargar {video.name}</a></p>}
      <div className={compare ? "pair" : "one"}>
        {compare && (
          <figure><AvatarCanvas ref={left} alt="Axira (método anterior)" className="face" paramsOverride={params} /><figcaption>Antes: reloj estimado</figcaption></figure>
        )}
        <figure><AvatarCanvas ref={right} alt="Axira (reloj del audio)" className="face" paramsOverride={params} /><figcaption>Nuevo: reloj del audio</figcaption></figure>
      </div>
    </section>
  );
}

export const STUDIO_CSS = `
.lab .studio{margin-top:28px;border-top:1px solid #33406a;padding-top:18px;display:flex;flex-direction:column;gap:10px}
.lab .studio h2{font-size:17px;margin:0}.lab .studio .hint{opacity:.75;margin:0;max-width:760px}
.lab .studio .pair{display:grid;grid-template-columns:1fr 1fr;gap:14px;max-width:880px}
.lab .studio .one{max-width:440px}
.lab .studio figure{margin:0}.lab .studio figcaption{font-size:12px;opacity:.75;margin-top:4px;text-align:center}
.lab .studio a{color:#7fc4ff}
`;
