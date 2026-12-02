// Axira Avatar Engine — plays REAL audio and drives the mouth from the audio clock.
//
// Any source works: an uploaded MP3/WAV (video production), a Telnyx call recording, or a
// server text-to-speech provider plugged in through `fetchAudio` (Azure, Kokoro, ElevenLabs…).
// The script is aligned to the audio (audio-align.mjs), the audio is played through Web Audio,
// and the mouth reads AudioContext.currentTime minus the device output latency. There is no
// estimated speed and therefore nothing to drift; when the audio stops, the mouth closes.

import { alignAudio, audioOnlyKeys } from "./audio-align.mjs";
import { toSpoken } from "./spoken.mjs";
import type { Lang, SpeechHooks, TimedKeys, VoiceEngine } from "./types";

export type AlignedClip = {
  buffer: AudioBuffer;
  keys: TimedKeys;
  words: { index: number; t: number }[];
  islands: { start: number; end: number }[];
  alignMs: number;
  spoken: string;
  mode: "script" | "audio-only";
};

/** Mono mix of an AudioBuffer (the aligner only needs one channel). */
export function monoOf(buffer: AudioBuffer): Float32Array {
  if (buffer.numberOfChannels === 1) return buffer.getChannelData(0);
  const out = new Float32Array(buffer.length);
  for (let c = 0; c < buffer.numberOfChannels; c++) { const d = buffer.getChannelData(c); for (let i = 0; i < d.length; i++) out[i] += d[i] / buffer.numberOfChannels; }
  return out;
}

/** Decodes audio bytes and aligns the script to it. Without a script, timing comes from the audio alone. */
export async function prepareClip(ctx: BaseAudioContext, bytes: ArrayBuffer, script: string, lang: Lang): Promise<AlignedClip> {
  const buffer = await ctx.decodeAudioData(bytes.slice(0));
  const mono = monoOf(buffer);
  const t0 = performance.now();
  if (!script.trim()) {
    const keys = audioOnlyKeys(mono, buffer.sampleRate) as TimedKeys;
    return { buffer, keys, words: [], islands: [], alignMs: Math.round(performance.now() - t0), spoken: "", mode: "audio-only" };
  }
  const spoken = toSpoken(script, lang).text;
  const r = alignAudio(mono, buffer.sampleRate, spoken, lang);
  return { buffer, keys: r.keys as TimedKeys, words: r.words, islands: r.islands, alignMs: r.ms, spoken, mode: "script" };
}

export class AudioClipVoice implements VoiceEngine {
  readonly id = "audio";
  voiceName = "audio|clip";
  private ctx: AudioContext | null = null;
  private src: AudioBufferSourceNode | null = null;
  private session = 0;
  /** Optional: where the played audio also goes (e.g. a MediaStream destination for video export). */
  tap: AudioNode | null = null;

  constructor(private fetchAudio?: (text: string, lang: Lang) => Promise<ArrayBuffer>) {}

  supported() { return typeof window !== "undefined" && typeof AudioContext !== "undefined"; }

  context() { return (this.ctx ||= new AudioContext({ latencyHint: "interactive" })); }

  /** Stops sound and mouth together (interruption). */
  cancel() {
    this.session++;
    const s = this.src; this.src = null;
    if (s) { s.onended = null; try { s.stop(); } catch { /* already stopped */ } }
  }

  /** Text-to-speech through `fetchAudio` (server voice), then aligned playback. */
  speak(text: string, opts: { lang: Lang; rate: number; chunkChars: number }, hooks: SpeechHooks) {
    if (!this.fetchAudio) { hooks.onError?.("no audio provider"); hooks.onDone?.(); return; }
    const my = ++this.session;
    const spoken = toSpoken(text, opts.lang).text;
    this.fetchAudio(spoken, opts.lang)
      .then(bytes => (my === this.session ? prepareClip(this.context(), bytes, spoken, opts.lang) : null))
      .then(clip => { if (clip && my === this.session) this.play(clip, hooks); })
      .catch(e => { if (my === this.session) { hooks.onError?.(String(e?.message || e)); hooks.onDone?.(); } });
  }

  /** Plays an aligned clip; the mouth clock is the audio clock. Returns a promise that resolves at the end. */
  play(clip: AlignedClip, hooks: SpeechHooks, offsetSec = 0, rate = 1): Promise<void> {
    this.cancel();
    const my = this.session;
    const ctx = this.context();
    return new Promise<void>(resolve => {
      const go = () => {
        if (my !== this.session) { resolve(); return; }
        const src = ctx.createBufferSource();
        src.buffer = clip.buffer;
        src.playbackRate.value = rate; // review in slow motion: the mouth clock slows down with it
        src.connect(ctx.destination);
        if (this.tap) src.connect(this.tap);
        this.src = src;
        const startAt = ctx.currentTime + 0.05;
        // what is heard now was scheduled `outputLatency` ago: subtract it so lips match the speaker
        const latency = () => ((ctx as AudioContext & { outputLatency?: number }).outputLatency || ctx.baseLatency || 0);
        const clock = () => ((ctx.currentTime - startAt - latency()) * rate + offsetSec) * 1000;
        src.onended = () => { if (this.src === src) this.src = null; hooks.onChunkEnd?.(); hooks.onDone?.(); resolve(); };
        src.start(startAt, offsetSec);
        hooks.onChunkStart?.(clip.spoken);
        hooks.onTimedStart?.(clock, clip.keys);
      };
      if (ctx.state === "suspended") ctx.resume().then(go, go); else go();
    });
  }
}
