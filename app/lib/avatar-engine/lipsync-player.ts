// Axira Avatar Engine — synchronization. Owns the clock that maps "now" to a position in the
// mouth timeline of the sentence being spoken.
//
// Browser voices do not expose their audio, so there is no audio clock. The best available
// signals are: the start/end of each utterance (reliable everywhere) and word boundaries
// (Edge/Safari/Firefox and local voices; NOT Chrome's Google voices or Chrome Android). The player:
//   • starts the timeline exactly when the voice starts a chunk,
//   • jumps to the right word on every boundary event (no accumulated drift),
//   • learns each voice's real speed from completed chunks when boundaries are missing,
//   • closes the mouth immediately when the chunk ends or is interrupted.
// An engine that does provide audio + timestamps (e.g. Azure visemes) can drive `seek()` from the
// audio clock instead; nothing else changes.

import { buildKeyframes, keyframesDuration, timeAtIndex, weightsAt } from "./phonetics.mjs";
import type { Lang, SyncStats } from "./types";

type Keys = ReturnType<typeof buildKeyframes>;

const SPEED_KEY = "avatar-engine:speed:";
const WORDS_KEY = "avatar-engine:words:"; // "1" = this voice reports word boundaries
/** Max wait for the first word event before starting anyway (voice slower to start than expected). */
const ARM_TIMEOUT_MS = 600;

export class LipSyncPlayer {
  private keys: Keys = [];
  private t0 = 0;       // performance.now() of the last sync point
  private pos0 = 0;     // timeline position at the last sync point
  private startAt = 0;
  private firstPos = 0; // timeline time where the first word starts (audio starts there, not at 0)
  private rate = 1;
  private active = false;
  private words = 0;
  private learned = 1;
  private voiceKey = "default";
  private lang: Lang = "es";
  private clock: (() => number) | null = null;
  private voiceHasWords = false;
  private armed = false;   // waiting for the first word event before moving the mouth
  private armedAt = 0; // audio clock (ms) when the voice engine provides real audio
  stats: SyncStats = { utterances: 0, boundaries: 0, lastDriftMs: 0, maxDriftMs: 0, learnedSpeed: 1 };
  offsetMs = 0;

  setVoice(key: string) {
    this.voiceKey = key || "default";
    try { const v = Number(localStorage.getItem(SPEED_KEY + this.voiceKey)); this.learned = v > 0.5 && v < 2 ? v : 1; } catch { this.learned = 1; }
    this.stats.learnedSpeed = this.learned;
    try { this.voiceHasWords = localStorage.getItem(WORDS_KEY + this.voiceKey) === "1"; } catch { this.voiceHasWords = false; }
  }

  /** A chunk of text started playing now. */
  start(text: string, lang: Lang, rate: number) {
    this.lang = lang;
    this.keys = buildKeyframes(text, lang);
    this.rate = rate || 1;
    this.t0 = this.startAt = performance.now();
    const first = text.search(/[\p{L}\p{N}]/u);
    this.firstPos = this.pos0 = first >= 0 ? Math.max(0, timeAtIndex(this.keys, first)) : 0;
    this.words = 0;
    this.active = true;
    // Browsers fire "start" before the sound actually comes out (measured ~250 ms on Windows).
    // Voices known to report words: keep the mouth closed until the first word is really spoken.
    this.armed = this.voiceHasWords;
    this.armedAt = this.t0;
    this.stats.utterances++;
  }

  /**
   * Audio-clock mode: the voice engine already knows exactly when each mouth shape happens in the
   * audio (e.g. Azure viseme events) and gives the playback position. No estimation, no drift.
   */
  startTimed(keys: Keys, clock: () => number) {
    this.keys = keys; this.clock = clock; this.active = true; this.words = 0;
    this.t0 = this.startAt = performance.now(); this.pos0 = this.firstPos = 0; this.rate = 1;
    this.stats.utterances++;
  }

  /** Updated timed keyframes (the voice engine synthesized more audio). */
  setTimedKeys(keys: Keys) { if (this.clock) this.keys = keys; }

  private speed() { return this.learned * this.rate; }

  /** Current timeline position (ms). */
  position(now = performance.now()) {
    if (this.clock) return this.clock() - this.offsetMs;
    if (this.armed) {
      if (now - this.armedAt < ARM_TIMEOUT_MS) return this.firstPos - 1;
      this.armed = false; this.t0 = now; this.startAt = now; // no word event came: run on the estimate
    }
    return this.pos0 + (now - this.t0) * this.speed() - this.offsetMs;
  }

  /** The voice reached the word starting at `charIndex`. */
  boundary(charIndex: number) {
    if (!this.active || this.clock) return;
    const now = performance.now();
    if (!this.voiceHasWords) { this.voiceHasWords = true; try { localStorage.setItem(WORDS_KEY + this.voiceKey, "1"); } catch { /* ignore */ } }
    if (this.armed) { // first real word: start the mouth exactly here
      this.armed = false;
      this.startAt = now;
      this.pos0 = timeAtIndex(this.keys, charIndex); this.t0 = now;
      this.words++; this.stats.boundaries++;
      return;
    }
    const target = timeAtIndex(this.keys, charIndex);
    const predicted = this.position(now) + this.offsetMs;
    const drift = Math.round(predicted - target);
    this.stats.boundaries++; this.words++;
    this.stats.lastDriftMs = drift;
    this.stats.maxDriftMs = Math.max(this.stats.maxDriftMs, Math.abs(drift));
    const elapsed = now - this.startAt;
    if (elapsed > 350 && target - this.firstPos > 150) {
      const measured = (target - this.firstPos) / elapsed / this.rate;
      if (measured > 0.5 && measured < 2.2) this.learned = this.learned * 0.7 + measured * 0.3;
      this.stats.learnedSpeed = this.learned;
    }
    this.pos0 = target; this.t0 = now; // snap to the word the voice is saying
  }

  /** Measurement only: how far (ms) the mouth timeline is from the word at `charIndex`, without correcting it. */
  probe(charIndex: number) {
    if (!this.active) return null;
    return Math.round(this.position() + this.offsetMs - timeAtIndex(this.keys, charIndex));
  }

  /** The chunk finished (or was cut). */
  end() {
    if (this.clock) { this.clock = null; this.active = false; return; }
    if (!this.active) return;
    const total = performance.now() - this.startAt;
    const dur = keyframesDuration(this.keys) - this.firstPos;
    if (this.words === 0 && total > 500 && dur > 300) {
      const measured = dur / total / this.rate;
      if (measured > 0.5 && measured < 2.2) this.learned = this.learned * 0.6 + measured * 0.4;
    }
    this.stats.learnedSpeed = this.learned;
    try { localStorage.setItem(SPEED_KEY + this.voiceKey, this.learned.toFixed(3)); } catch { /* ignore */ }
    this.active = false;
  }

  stop() { this.active = false; this.clock = null; }
  isActive() { return this.active; }

  /**
   * Target shape weights right now. When the timeline already finished but the voice has not
   * (voice slower than predicted), the mouth keeps a soft neutral speaking position instead of
   * freezing open or closed.
   */
  sample(now = performance.now()): Record<string, number> {
    if (!this.active) return { rest: 1 };
    if (this.armed && now - this.armedAt < ARM_TIMEOUT_MS) return { rest: 1 }; // sound not out yet
    const pos = this.position(now);
    const dur = keyframesDuration(this.keys);
    if (this.clock) return weightsAt(this.keys, pos); // exact timing: no "keep talking" guess
    if (pos < dur - 60) return weightsAt(this.keys, pos);
    // Voice still going past the predicted end: soft neutral motion for a short while only, then
    // rest, so the mouth never keeps "talking" after the sound has stopped (measured on Windows/Chrome:
    // the end event arrives ~150 ms after the audio).
    const over = pos - (dur - 60);
    if (over > 260) return { rest: 1 };
    const wobble = 0.5 + 0.5 * Math.sin(now / 95);
    const k = 1 - over / 260;
    return { rest: 1 - 0.45 * k, e: 0.25 * wobble * k, half: 0.2 * k };
  }

  get language() { return this.lang; }
}
