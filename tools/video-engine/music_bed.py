#!/usr/bin/env python3
"""AxiomAI — background music bed made by code (ours, no third-party license).

    python3 tools/video-engine/music_bed.py out.wav --seconds 30 [--mood calido|energico|corporativo|calmado] [--bpm 96] [--seed 3]

Soft pads on a 4-chord progression + a light pulse (and, for "energico", a kick on the beats), with fade in/out.
It is a functional bed to sit 20–25 dB under the voice (render-video.mjs ducks it), not a composed score:
for a featured track use music the user owns or licenses, or a GPU music model (see docs/video-engine/PRODUCCION.md).
"""
import argparse, wave
import numpy as np

SR = 48000
# chords as semitones from A3 (220 Hz)
MOODS = {
    "calido":      {"prog": [[0, 4, 7, 11], [5, 9, 12, 16], [2, 5, 9, 12], [7, 11, 14, 17]], "bpm": 92, "pulse": 0.10, "kick": 0.0, "bright": 0.35},
    "energico":    {"prog": [[0, 3, 7, 10], [8, 12, 15, 19], [3, 7, 10, 14], [10, 14, 17, 21]], "bpm": 118, "pulse": 0.16, "kick": 0.22, "bright": 0.55},
    "corporativo": {"prog": [[0, 4, 7, 12], [7, 11, 14, 19], [9, 12, 16, 21], [5, 9, 12, 17]], "bpm": 100, "pulse": 0.13, "kick": 0.10, "bright": 0.45},
    "calmado":     {"prog": [[0, 4, 7, 11], [9, 12, 16, 19], [5, 9, 12, 16], [7, 11, 14, 17]], "bpm": 76, "pulse": 0.05, "kick": 0.0, "bright": 0.25},
}


def pad(freqs, n, bright, rng):
    t = np.arange(n) / SR
    out = np.zeros(n)
    for f in freqs:
        for det in (-0.12, 0.0, 0.12):                      # three slightly detuned voices = warm chorus
            ph = rng.uniform(0, 2 * np.pi)
            ff = f * 2 ** (det / 12)
            out += np.sin(2 * np.pi * ff * t + ph) + bright * 0.35 * np.sin(4 * np.pi * ff * t + ph)
    att = np.minimum(1, t / 0.35); rel = np.minimum(1, (t[-1] - t) / 0.4 + 1e-9)
    return out * att * rel / (len(freqs) * 3)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out"); ap.add_argument("--seconds", type=float, required=True)
    ap.add_argument("--mood", default="calido", choices=sorted(MOODS)); ap.add_argument("--bpm", type=float)
    ap.add_argument("--seed", type=int, default=3)
    a = ap.parse_args()
    m = MOODS[a.mood]; bpm = a.bpm or m["bpm"]; rng = np.random.default_rng(a.seed)
    n = int(a.seconds * SR); beat = 60 / bpm; bar = int(4 * beat * SR)
    x = np.zeros(n + bar)
    for k, start in enumerate(range(0, n, bar)):
        chord = m["prog"][k % 4]
        x[start:start + bar] += pad([220 * 2 ** (s / 12) for s in chord], bar, m["bright"], rng)
        # bass: chord root an octave down, on beats 1 and 3
        root = 110 * 2 ** (chord[0] / 12)
        for b in (0, 2):
            s0 = start + int(b * beat * SR); L = int(beat * 1.6 * SR); t = np.arange(L) / SR
            x[s0:s0 + L] += 0.35 * np.sin(2 * np.pi * root * t) * np.exp(-t * 2.2)
    x = x[:n]
    t = np.arange(n) / SR
    # pulse: soft eighth-note shimmer (filtered noise ticks), adds motion without competing with the voice
    if m["pulse"]:
        tick = np.zeros(n); step = int(beat / 2 * SR); L = int(0.03 * SR)
        env = np.exp(-np.arange(L) / (0.006 * SR)); noise = rng.normal(0, 1, L) * env
        noise = np.convolve(noise, [1, -0.9], mode="same")    # high-passed tick
        for s0 in range(0, n - L, step): tick[s0:s0 + L] += noise
        x += m["pulse"] * tick
    if m["kick"]:
        L = int(0.25 * SR); tk = np.arange(L) / SR
        kick = np.sin(2 * np.pi * (50 + 90 * np.exp(-tk * 30)) * tk) * np.exp(-tk * 12)
        for s0 in range(0, n - L, int(beat * SR)): x[s0:s0 + L] += m["kick"] * kick
    fade = np.minimum(1, np.minimum(t / 1.5, (a.seconds - t) / 2.0))
    x *= np.clip(fade, 0, 1)
    x = x / (np.abs(x).max() + 1e-9) * 0.5                   # −6 dBFS peak; render-video.mjs sets the real level
    st = np.stack([x, np.roll(x, int(0.012 * SR))], 1)       # tiny delay on the right = width
    with wave.open(a.out, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((st * 32767).astype("<i2").tobytes())
    print(a.out)


if __name__ == "__main__":
    main()
