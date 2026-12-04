// Axira Avatar Engine — VoiceEngine backed by Azure Speech (neural voice + viseme events).
// The mouth follows the REAL audio clock: each viseme event says exactly when a sound happens in
// the audio, and the player reports its playback position. Used only when the server has an Azure
// key configured (free F0 tier); otherwise AutoVoice keeps using the free browser voice.

import { speakableText } from "../axira-voice.mjs";
import { visemeKeyframes } from "./azure-visemes.mjs";
import { BrowserVoice } from "./browser-voice";
import { KokoroVoice, prewarmNaturalVoice } from "./kokoro-voice";
import type { Lang, SpeechHooks, VoiceEngine } from "./types";

type TokenInfo = { enabled: boolean; token?: string; region?: string; voices?: Record<Lang, string>; expiresAt?: number };
type SDK = typeof import("microsoft-cognitiveservices-speech-sdk");

let tokenCache: TokenInfo | null = null;
let checkedAt = 0;
let disabledUntil = 0; // after a failure (quota used up, offline) use the browser voice for a while

async function getToken(): Promise<TokenInfo> {
  if (tokenCache?.enabled && (tokenCache.expiresAt || 0) > Date.now() + 30_000) return tokenCache;
  if (tokenCache && !tokenCache.enabled && Date.now() - checkedAt < 10 * 60_000) return tokenCache; // not configured: don't ask again for a while
  try {
    const r = await fetch("/api/avatar/speech-token", { cache: "no-store" });
    tokenCache = (await r.json()) as TokenInfo;
    checkedAt = Date.now();
  } catch { tokenCache = { enabled: false }; checkedAt = Date.now(); }
  return tokenCache;
}

const xml = (s: string) => s.replace(/[<>&'"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]!));

export class AzureVoice implements VoiceEngine {
  readonly id = "azure";
  private session = 0;
  private stopFn: (() => void) | null = null;
  voiceName = "";

  supported() { return typeof window !== "undefined" && typeof AudioContext !== "undefined"; }

  cancel() { this.session++; const s = this.stopFn; this.stopFn = null; try { s?.(); } catch { /* ignore */ } }

  /** Resolves false (without speaking) when Azure is not available, so the caller can fall back. */
  async trySpeak(text: string, opts: { lang: Lang; rate: number }, hooks: SpeechHooks): Promise<boolean> {
    if (Date.now() < disabledUntil) return false;
    const clean = speakableText(text);
    if (!clean) return false;
    const info = await getToken();
    if (!info.enabled || !info.token || !info.region) return false;
    this.cancel();
    const my = this.session;
    let sdk: SDK;
    try { sdk = await import("microsoft-cognitiveservices-speech-sdk"); } catch { return false; }
    if (my !== this.session) return true;

    const voice = info.voices?.[opts.lang] || (opts.lang === "en" ? "en-US-JennyNeural" : "es-PR-KarinaNeural");
    this.voiceName = `azure|${voice}`;
    const cfg = sdk.SpeechConfig.fromAuthorizationToken(info.token, info.region);
    cfg.speechSynthesisVoiceName = voice;
    const player = new sdk.SpeakerAudioDestination();
    const synth = new sdk.SpeechSynthesizer(cfg, sdk.AudioConfig.fromSpeakerOutput(player));
    const events: { ms: number; id: number }[] = [];
    let started = false, finished = false, failed = false;
    const done = () => { if (finished || my !== this.session) return; finished = true; hooks.onChunkEnd?.(); hooks.onDone?.(); };

    synth.visemeReceived = (_s, e) => {
      events.push({ ms: e.audioOffset / 10_000, id: e.visemeId });
      if (started) hooks.onTimedKeys?.(visemeKeyframes(events)); // refresh while audio streams
    };
    player.onAudioStart = () => {
      if (my !== this.session) return;
      started = true;
      hooks.onTimedStart?.(() => player.currentTime * 1000, visemeKeyframes(events));
    };
    player.onAudioEnd = () => done();
    this.stopFn = () => { try { player.pause(); } catch { /* ignore */ } try { synth.close(); } catch { /* ignore */ } };

    const rate = Math.round((opts.rate - 1) * 100);
    const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${opts.lang === "en" ? "en-US" : "es-PR"}"><voice name="${voice}"><prosody rate="${rate >= 0 ? "+" : ""}${rate}%">${xml(clean)}</prosody></voice></speak>`;

    return new Promise<boolean>(resolve => {
      synth.speakSsmlAsync(ssml, r => {
        if (r.reason === sdk.ResultReason.SynthesizingAudioCompleted) {
          resolve(true);
          // Phones may block audio that does not start from a tap: if it never starts, fall back.
          setTimeout(() => { if (!started && my === this.session && !finished) { failed = true; this.stopFn?.(); disabledUntil = Date.now() + 10 * 60_000; resolve(false); hooks.onError?.("azure-autoplay"); } }, 3000);
        } else {
          failed = true; disabledUntil = Date.now() + 10 * 60_000; tokenCache = null;
          try { synth.close(); } catch { /* ignore */ }
          resolve(false);
        }
      }, () => {
        failed = true; disabledUntil = Date.now() + 10 * 60_000; tokenCache = null;
        try { synth.close(); } catch { /* ignore */ }
        resolve(false);
      });
    }).then(ok => ok && !failed);
  }

  speak(text: string, opts: { lang: Lang; rate: number; chunkChars: number }, hooks: SpeechHooks) {
    void this.trySpeak(text, opts, hooks).then(ok => { if (!ok) hooks.onError?.("azure-unavailable"); });
  }
}

/**
 * Picks the best available voice; callers only see one VoiceEngine:
 *   1. Azure, only if the server has it configured (today it is not: owner decision, 1 dic 2026)
 *   2. AxiomAI natural voice (Kokoro in the browser, self-hosted, Spanish) once it has loaded
 *   3. the browser's own voice (always available; also used while the natural voice downloads)
 */
export class AutoVoice implements VoiceEngine {
  readonly id = "auto";
  private azure = new AzureVoice();
  private natural = new KokoroVoice();
  private browser = new BrowserVoice();
  private session = 0;
  voiceName = "";

  constructor() { prewarmNaturalVoice(); }

  supported() { return this.browser.supported() || this.azure.supported() || this.natural.supported(); }
  cancel() { this.session++; this.azure.cancel(); this.natural.cancel(); this.browser.cancel(); }

  speak(text: string, opts: { lang: Lang; rate: number; chunkChars: number }, hooks: SpeechHooks) {
    this.cancel();
    const my = this.session;
    const local = () => {
      if (my !== this.session) return;
      if (this.natural.trySpeak(text, opts, { ...hooks, onError: (e) => hooks.onError?.(e) })) { this.voiceName = this.natural.voiceName; return; }
      this.browser.speak(text, opts, hooks);
      this.voiceName = this.browser.voiceName;
    };
    if (!this.azure.supported()) { local(); return; }
    void this.azure.trySpeak(text, opts, {
      ...hooks,
      onTimedStart: (clock, keys) => { this.voiceName = this.azure.voiceName; hooks.onTimedStart?.(clock, keys); },
      onError: (e) => { if (e === "azure-autoplay") local(); else hooks.onError?.(e); },
    }).then(ok => { if (!ok) local(); });
  }
}
