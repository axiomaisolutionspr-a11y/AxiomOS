// Axira Avatar Engine — VoiceEngine backed by the browser's own speech synthesis (free, local).

import { pickVoice, speakableText } from "../axira-voice.mjs";
import type { Lang, SpeechHooks, VoiceEngine } from "./types";

/** Splits text into short utterances at sentence/comma boundaries (more resync points). */
export function splitForSpeech(text: string, max: number): string[] {
  const parts = text.match(/[^.!?…;:,]+[.!?…;:,]*\s*/g) || [text];
  const out: string[] = [];
  let cur = "";
  for (const p of parts) {
    if ((cur + p).length > max && cur.trim()) { out.push(cur.trim()); cur = ""; }
    cur += p;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export class BrowserVoice implements VoiceEngine {
  readonly id = "browser";
  private session = 0;
  voiceName = "";

  supported() { return typeof window !== "undefined" && "speechSynthesis" in window; }

  cancel() { this.session++; try { window.speechSynthesis?.cancel(); } catch { /* ignore */ } }

  speak(text: string, opts: { lang: Lang; rate: number; chunkChars: number }, hooks: SpeechHooks) {
    const synth = this.supported() ? window.speechSynthesis : undefined;
    const clean = speakableText(text);
    if (!synth || !clean) { hooks.onDone?.(); return; }
    this.cancel();
    const my = this.session;
    const voice = pickVoice(synth.getVoices(), opts.lang) as SpeechSynthesisVoice | null;
    this.voiceName = voice ? `${voice.name}|${voice.lang}` : `default|${opts.lang}`;
    const parts = splitForSpeech(clean, opts.chunkChars);
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part);
      u.lang = voice?.lang || (opts.lang === "en" ? "en-US" : "es-US");
      if (voice) u.voice = voice;
      u.rate = opts.rate; u.pitch = 1.03;
      u.onstart = () => { if (my === this.session) hooks.onChunkStart?.(part); };
      u.onboundary = (e) => { if (my === this.session && (!e.name || e.name === "word")) hooks.onBoundary?.(e.charIndex); };
      const finish = (err?: string) => {
        if (my !== this.session) return;
        hooks.onChunkEnd?.();
        if (err && err !== "interrupted" && err !== "canceled") hooks.onError?.(err);
        if (i === parts.length - 1) hooks.onDone?.();
      };
      u.onend = () => finish();
      u.onerror = (e) => finish((e as SpeechSynthesisErrorEvent).error);
      try { synth.speak(u); } catch { finish("speak-failed"); }
    });
  }
}
