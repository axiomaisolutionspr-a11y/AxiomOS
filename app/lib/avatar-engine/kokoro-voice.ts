// AxiomAI natural voice for the live avatar. Kokoro-82M (Apache 2.0) runs in a worker in the user's
// browser from files our own site serves (public/voice, built by tools/avatar-voice/build_web_assets.sh).
// No third-party service at runtime, no cost per minute.
//
//   text → speakable → spoken form (numbers, prices…) → sentences → our Spanish phonemes (es-g2p)
//        → worker (Kokoro) → audio → aligned to the script (audio-align) → mouth on the audio clock
//
// The next sentence is synthesized while the current one plays, so speech is continuous. Spanish
// only for now (English stays on the browser voice until we add an English phonemizer).

import { speakableText } from "../axira-voice.mjs";
import { alignAudio } from "./audio-align.mjs";
import { spanishToIPA } from "./es-g2p.mjs";
import { toSpoken } from "./spoken.mjs";
import type { Lang, SpeechHooks, TimedKeys, VoiceEngine } from "./types";

type State = "off" | "loading" | "ready" | "failed";
const SR = 24000;
const PREF_KEY = "axira-voice"; // "natural" | "browser" (internal override)

let worker: Worker | null = null;
let state: State = "off";
let vocab: Record<string, number> | null = null;
let backend = "";
let loadMs = 0;
let ctx: AudioContext | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (p: Float32Array) => void; reject: (e: Error) => void }>();
const readyWaiters: ((ok: boolean) => void)[] = [];

/** Shared audio output. Call from a tap/click so phones allow sound. */
export function audioContext(): AudioContext | null {
  if (typeof window === "undefined" || typeof AudioContext === "undefined") return null;
  if (!ctx) ctx = new AudioContext({ latencyHint: "interactive" });
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  return ctx;
}

/** Whether this device should download the natural voice (~120 MB once, then cached). */
export function naturalVoiceAllowed(): boolean {
  if (typeof window === "undefined" || typeof Worker === "undefined" || typeof WebAssembly === "undefined") return false;
  try {
    const pref = localStorage.getItem(PREF_KEY);
    if (pref === "browser") return false;
    if (pref === "natural") return true;
  } catch { /* ignore */ }
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };
  if (nav.connection?.saveData || /(^|-)2g$/.test(nav.connection?.effectiveType || "")) return false;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent);
  return !mobile && (nav.hardwareConcurrency || 4) >= 4 && (nav.deviceMemory ?? 8) >= 4;
}

/** Starts loading the natural voice in the background (first time: download; later: cache). */
export function prewarmNaturalVoice(): void {
  if (state !== "off" || !naturalVoiceAllowed()) return;
  state = "loading";
  try {
    worker = new Worker("/voice/kokoro-worker.mjs", { type: "module" });
  } catch { state = "failed"; return; }
  worker.onmessage = (e: MessageEvent) => {
    const m = e.data;
    if (m.type === "ready") { vocab = m.vocab; backend = m.ep; loadMs = m.loadMs; state = "ready"; readyWaiters.splice(0).forEach(f => f(true)); }
    else if (m.type === "audio") { pending.get(m.id)?.resolve(m.pcm); pending.delete(m.id); }
    else if (m.type === "error") {
      if (m.id) { pending.get(m.id)?.reject(new Error(m.error)); pending.delete(m.id); }
      else { state = "failed"; readyWaiters.splice(0).forEach(f => f(false)); }
    }
  };
  worker.onerror = () => { state = "failed"; readyWaiters.splice(0).forEach(f => f(false)); };
  worker.postMessage({ type: "init" });
}

export function naturalVoiceStatus() { return { state, backend, loadMs }; }

/** Resolves when the voice is ready (true) or failed (false). */
export function whenNaturalVoiceReady(): Promise<boolean> {
  if (state === "ready") return Promise.resolve(true);
  if (state === "failed" || state === "off") return Promise.resolve(false);
  return new Promise(r => readyWaiters.push(r));
}

function synth(ids: number[], voice: string, speed: number): Promise<Float32Array> {
  const id = nextId++;
  return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); worker!.postMessage({ type: "synth", id, ids, voice, speed }); });
}

/** Sentences; the first one is cut at a comma when long, so the voice starts sooner. */
export function sentencesForSpeech(text: string): string[] {
  const out: string[] = [];
  for (const s of text.match(/[^.!?…]+[.!?…]*/g) || [text]) {
    const t = s.trim();
    if (!t) continue;
    if (t.length <= 220) { out.push(t); continue; }
    let cur = "";
    for (const part of t.split(/(?<=,)\s+/)) { if ((cur + " " + part).length > 200 && cur) { out.push(cur.trim()); cur = ""; } cur += " " + part; }
    if (cur.trim()) out.push(cur.trim());
  }
  if (out.length && out[0].length > 90) {
    const i = out[0].indexOf(", ", 25);
    if (i > 0 && i < 90) out.splice(0, 1, out[0].slice(0, i + 1), out[0].slice(i + 2));
  }
  return out;
}

export class KokoroVoice implements VoiceEngine {
  readonly id = "natural";
  voiceName = "axiomai|natural-es";
  private session = 0;
  private sources: AudioBufferSourceNode[] = [];

  supported() { return naturalVoiceAllowed(); }
  ready() { return state === "ready" && !!vocab; }

  cancel() {
    this.session++;
    for (const s of this.sources.splice(0)) { s.onended = null; try { s.stop(); } catch { /* already stopped */ } }
  }

  /** Speaks Spanish text with the natural voice. Returns false (without speaking) if it cannot. */
  trySpeak(text: string, opts: { lang: Lang; rate: number }, hooks: SpeechHooks): boolean {
    const ac = audioContext();
    if (opts.lang !== "es" || !this.ready() || !ac || ac.state !== "running") return false;
    const clean = speakableText(text);
    if (!clean) return false;
    this.cancel();
    const my = this.session;
    this.voiceName = `axiomai|kokoro-ef_dora|${backend}`;
    const parts = sentencesForSpeech(toSpoken(clean, "es").text);
    const latency = () => ((ac as AudioContext & { outputLatency?: number }).outputLatency || ac.baseLatency || 0);
    let t0 = 0;                       // audio-context time where speech starts
    let cursor = 0;                   // seconds of speech scheduled so far (relative to t0)
    let keys: TimedKeys = [];
    let started = false, remaining = parts.length;
    const clock = () => (ac.currentTime - t0 - latency()) * 1000;
    const toIds = (s: string) => [...spanishToIPA(s)].map(c => vocab![c]).filter((v): v is number => v !== undefined);
    const requests = parts.map((_, i) => (i < 2 ? synth(toIds(parts[i]), "ef_dora", opts.rate || 1) : null));

    const playNext = async (i: number) => {
      if (my !== this.session || i >= parts.length) return;
      if (i + 2 < parts.length && !requests[i + 2]) requests[i + 2] = synth(toIds(parts[i + 2]), "ef_dora", opts.rate || 1); // keep 2 ahead
      let pcm: Float32Array;
      try { pcm = await (requests[i] ||= synth(toIds(parts[i]), "ef_dora", opts.rate || 1)); }
      catch (e) { if (my === this.session) { hooks.onError?.(String((e as Error).message)); if (!started) hooks.onDone?.(); } return; }
      if (my !== this.session) return;
      const pause = i === 0 ? 0 : /[?!]$/.test(parts[i - 1]) ? 0.3 : 0.24;
      if (!started) { t0 = ac.currentTime + 0.08; cursor = 0; }
      else cursor = Math.max(cursor + pause, ac.currentTime - t0 + 0.02);
      // mouth: this sentence aligned to its own audio, placed on the shared clock
      const a = alignAudio(pcm, SR, parts[i], "es");
      const off = cursor * 1000;
      const add = (a.keys as TimedKeys).filter(k => k.t > 0).map(k => ({ ...k, t: k.t + off }));
      keys = [...keys.filter(k => k.t < off), ...add];
      const buf = ac.createBuffer(1, pcm.length, SR);
      buf.copyToChannel(new Float32Array(pcm), 0);
      const src = ac.createBufferSource();
      src.buffer = buf; src.connect(ac.destination);
      src.onended = () => {
        this.sources = this.sources.filter(s => s !== src);
        // one continuous audio clock for the whole answer: report the end only after the last sentence
        if (--remaining === 0 && my === this.session) { hooks.onChunkEnd?.(); hooks.onDone?.(); }
      };
      src.start(t0 + cursor);
      this.sources.push(src);
      if (!started) { started = true; hooks.onChunkStart?.(parts[i]); hooks.onTimedStart?.(clock, keys); }
      else hooks.onTimedKeys?.(keys);
      cursor += pcm.length / SR;
      void playNext(i + 1);
    };
    void playNext(0);
    return true;
  }

  speak(text: string, opts: { lang: Lang; rate: number; chunkChars: number }, hooks: SpeechHooks) {
    if (!this.trySpeak(text, opts, hooks)) { hooks.onError?.("natural-voice-unavailable"); hooks.onDone?.(); }
  }
}
