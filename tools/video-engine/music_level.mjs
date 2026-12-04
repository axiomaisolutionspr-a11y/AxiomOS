// AxiomAI Video Engine — music level MEASURED against the voice (rules 34–35 of docs/video-engine/CURRICULO_VIDEO_IA.md).
//
// Before: music at a fixed volume (0.18). Our own tracks differ by 16 dB in loudness (−23.7 to −7.3 LUFS), so the
// same volume left a loud track only ~13 dB under the voice. Now, for every render:
//   1. the music is set so that, in the pauses, it sits ~12 dB under the voice (audible, not competing);
//   2. the real ducking (sidechain on the voice) is applied and the music is measured ONLY while someone speaks;
//   3. it must end ≥ 20 dB under the voice there (WCAG 1.4.7) but not buried (> 25 dB = inaudible; practice band
//      18–24 dB): too loud → lowered, buried → raised, measured again (≤ 6 rounds). Numbers go to the render report.
// Level = RMS in dB over 20 ms frames (no K-weighting): good enough to compare two tracks in the same mix.
import { spawnSync } from "node:child_process";

const SR = 16000, HOP = 320; // 20 ms
const ffmpegF32 = (args) => {
  const r = spawnSync("ffmpeg", ["-v", "error", ...args, "-ac", "1", "-ar", String(SR), "-f", "f32le", "-"], { maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`ffmpeg: ${String(r.stderr).slice(-300)}`);
  return new Float32Array(r.stdout.buffer, r.stdout.byteOffset, Math.floor(r.stdout.length / 4));
};
const frames = (x) => {
  const n = Math.floor(x.length / HOP), out = new Float64Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = i * HOP; k < (i + 1) * HOP; k++) s += x[k] * x[k]; out[i] = s / HOP; }
  return out;
};
const db = (p) => 10 * Math.log10(p + 1e-12);
const meanDb = (pw, mask, want) => { let s = 0, c = 0; for (let i = 0; i < pw.length; i++) if (mask[i] === want) { s += pw[i]; c++; } return c ? db(s / c) : null; };

/** Speech mask from the voice track: frames within 35 dB of the loud speech level. */
function speechMask(vp) {
  const sorted = Array.from(vp).sort((a, b) => a - b), ref = db(sorted[Math.floor(sorted.length * 0.95)] || 0);
  return Uint8Array.from(vp, (p) => (db(p) > ref - 35 ? 1 : 0));
}

/** The same chain the final mix uses (volume → fades → sidechain ducking on the voice). */
export function musicChain(gain, total, duck, inV = "[voz2]", inM = "[mraw]", out = "[musd]") {
  const pre = `${inM}volume=${gain.toFixed(5)},atrim=0:${total.toFixed(3)},afade=t=in:d=1,afade=t=out:st=${Math.max(0, total - 1.5).toFixed(3)}:d=1.5`;
  return duck ? `${pre}[mpre];[mpre]${inV}sidechaincompress=threshold=0.006:ratio=20:attack=15:release=350${out}` : `${pre}${out}`;
}

/**
 * voiceFile: the joined voice/scene audio. musicFile: the track. Returns { gain, report }.
 * pref = spec.music.volume (0.2 = default); it only nudges the level, never below the 20 dB rule.
 */
export function levelMusic(voiceFile, musicFile, total, { duck = true, pref = 0.2, minSepDb = 20, targetSepDb = 22, maxSepDb = 25, pauseSepDb = 12, fixedGain = null } = {}) {
  const v = ffmpegF32(["-i", voiceFile, "-t", total.toFixed(3)]);
  const vp = frames(v), mask = speechMask(vp);
  const voiceDb = meanDb(vp, mask, 1);
  const raw = ffmpegF32(["-stream_loop", "-1", "-i", musicFile, "-t", total.toFixed(3)]);
  const rawDb = db(frames(raw).reduce((a, b) => a + b, 0) / Math.max(1, Math.floor(raw.length / HOP)));
  const nudge = 20 * Math.log10(Math.max(0.02, pref) / 0.2);
  let gainDb = fixedGain != null ? 20 * Math.log10(fixedGain) : voiceDb - pauseSepDb + nudge - rawDb;
  const rounds = [];
  for (let k = 0; k < 6; k++) {
    const gain = 10 ** (gainDb / 20);
    const fc = `[0:a]aresample=${SR},asplit=2[voz1][voz2];[1:a]aresample=${SR}[mraw];${musicChain(gain, total, duck)};[voz1]anullsink`;
    const m = ffmpegF32(["-i", voiceFile, "-stream_loop", "-1", "-i", musicFile, "-filter_complex", fc, "-map", "[musd]", "-t", total.toFixed(3)]);
    const mp = frames(m).subarray(0, vp.length);
    const underSpeech = meanDb(mp, mask, 1), inPauses = meanDb(mp, mask, 0);
    const sep = voiceDb - underSpeech;
    rounds.push({ gain_db: +gainDb.toFixed(1), music_under_speech_db: +underSpeech.toFixed(1), music_in_pauses_db: inPauses == null ? null : +inPauses.toFixed(1), separation_db: +sep.toFixed(1) });
    if (fixedGain != null || (sep >= minSepDb && sep <= maxSepDb + nudge)) break;
    gainDb += sep - (targetSepDb + nudge * (sep > maxSepDb ? 1 : 0));   // too loud → down; buried → up
  }
  const last = rounds[rounds.length - 1];
  return { gain: 10 ** (gainDb / 20), report: { voice_db: +voiceDb.toFixed(1), music_track_db: +rawDb.toFixed(1), ...last, ok: last.separation_db >= minSepDb, rounds: rounds.length, rule: `música ≥ ${minSepDb} dB bajo la voz mientras se habla` } };
}
