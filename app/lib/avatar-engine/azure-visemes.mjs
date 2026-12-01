// Azure Speech viseme IDs (0–21, same table for Spanish and English) → this engine's mouth shapes.
// https://learn.microsoft.com/azure/ai-services/speech-service/how-to-speech-synthesis-viseme
const MAP = {
  0: ["rest", 1],                       // silence
  1: ["a", 0.7], 2: ["a", 0.9], 3: ["o", 0.85], 4: ["e", 0.8], 5: ["e", 0.6],
  6: ["i", 0.8], 7: ["u", 0.85], 8: ["o", 0.8], 9: ["a", 0.85], 10: ["o", 0.8], 11: ["a", 0.8],
  12: ["half", 0.5], 13: ["half", 0.5], 14: ["half", 0.45], 15: ["s", 0.6], 16: ["s", 0.7],
  17: ["half", 0.45], 18: ["half", 0.9], 19: ["half", 0.4], 20: ["half", 0.4], 21: ["mbp", 1],
};

/** Maps one viseme id to [shape, weight]. Unknown ids fall back to a soft half-open mouth. */
export function visemeShape(id) { return MAP[id] || ["half", 0.4]; }

/**
 * Turns timed viseme events [{ ms, id }] (ms = start of the sound in the audio) into keyframes for
 * weightsAt(). The keyframe sits in the middle of each sound (where the mouth reaches the shape),
 * short sounds are softened and the mouth returns to rest after the last one.
 */
export function visemeKeyframes(events) {
  const ev = [...events].sort((a, b) => a.ms - b.ms);
  const keys = [];
  for (let i = 0; i < ev.length; i++) {
    const start = ev[i].ms, next = i + 1 < ev.length ? ev[i + 1].ms : start + 120;
    const len = Math.max(1, next - start);
    const [shape, w0] = visemeShape(ev[i].id);
    const w = shape === "mbp" ? w0 : w0 * Math.min(1, 0.55 + len / 160); // very short sounds barely show
    keys.push({ t: start + Math.min(len * 0.45, 70), shape, w, index: -1 });
  }
  if (keys.length) keys.push({ t: keys[keys.length - 1].t + 140, shape: "rest", w: 1, index: -1 });
  return keys;
}
