#!/usr/bin/env python3
"""AxiomAI — adapt a LivePortrait motion template (.pkl) recorded from one person before driving another.

    python3 tools/avatar-portrait/tune_motion.py entrada.pkl salida.pkl [--exp 0.45] [--eyes 1.0] [--lips 0] [--head 1.0]

Why (tested 3-dic-2026): driving Axira with Rolando's real motion at full strength copied HIS habits — pursed
lips, squinting, a grimace — onto her face. Expressions are personal; head motion and blinks are universal.
So, frame by frame, relative to the first driving frame:
  * lips (keypoints 6, 12, 14, 17, 19, 20): 0 by default → mouth stays as in the photo; the lip sync engine
    (MuseTalk) draws the speech later from the real audio, so the driver's speech never leaks in.
  * eyes (11, 13, 15, 16, 18): full → real blinks and eye openness.
  * the rest (brows, cheeks, face shape): scaled down (--exp) → expressive but not someone else's grimace.
  * head rotation/translation: kept (--head scales the rotation angle).
"""
import argparse, pickle
import numpy as np

LIPS = [6, 12, 14, 17, 19, 20]
EYES = [11, 13, 15, 16, 18]


def scale_rotation(R, f):
    """Scale a rotation's angle by f (axis-angle), so head motion can be calmer or livelier."""
    import cv2
    v, _ = cv2.Rodrigues(np.asarray(R, np.float64)); M, _ = cv2.Rodrigues(v * f)
    return M


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("inp"); ap.add_argument("out")
    ap.add_argument("--exp", type=float, default=0.45); ap.add_argument("--eyes", type=float, default=1.0)
    ap.add_argument("--lips", type=float, default=0.0); ap.add_argument("--head", type=float, default=1.0)
    ap.add_argument("--eyes-from", help="take the blink from another template (.pkl)")
    ap.add_argument("--blink-at", type=float, nargs="*", default=[1.4, 4.0], help="seconds where to place it (with --eyes-from)")
    ap.add_argument("--keep-blinks", type=int, default=-1, help="keep only the N strongest blinks (-1 = all)")
    ap.add_argument("--blink-window", type=float, default=1.2, help="seconds; eye changes slower than this are removed")
    a = ap.parse_args()
    d = pickle.load(open(a.inp, "rb")); M = d["motion"]
    e0 = np.array(M[0]["exp"]); R0 = np.array(M[0]["R"]); t0 = np.array(M[0]["t"])
    w = np.full((21, 1), a.exp, np.float32); w[LIPS] = a.lips; w[EYES] = a.eyes
    E = np.stack([np.array(m["exp"])[0] for m in M])  # (n, 21, 3)
    D = E - e0[0]
    # eyes: keep only FAST changes (blinks, < ~0.5 s). Slow drifts are the driver's own squint or looking down,
    # which on another face read as "eyes closed for seconds" (seen in test lp3).
    from scipy.ndimage import median_filter
    k = max(3, int(a.blink_window * d.get("output_fps", 25)) | 1)
    for j in EYES:
        D[:, j] = D[:, j] - median_filter(D[:, j], size=(k, 1), mode="nearest")
    if a.keep_blinks >= 0:  # keep only the N strongest blinks (the body video is cycled: too many blinks = 30+/min)
        sig = D[:, EYES, 1].mean(1); sig = sig - np.median(sig)
        amp = np.abs(sig); ev = []
        for i in np.argsort(-amp):
            if amp[i] < 0.3 * amp.max(): break
            if all(abs(i - j) > 8 for j in ev): ev.append(int(i))
        keep = sorted(ev[:a.keep_blinks]); mask = np.zeros(len(M), bool)
        for c in keep: mask[max(0, c - 6):c + 7] = True
        for j in EYES: D[~mask, j] = 0
        print(f"parpadeos encontrados en el conductor: {len(ev)}; conservados en cuadros {keep}")
    if a.eyes_from:  # blinks from another real recording (the main driver may have none: Axira's clip has 0)
        d2 = pickle.load(open(a.eyes_from, "rb"))["motion"]
        E2 = np.stack([np.array(m["exp"])[0] for m in d2]); D2 = E2 - E2[0]
        for j in EYES: D2[:, j] = D2[:, j] - median_filter(D2[:, j], size=(k, 1), mode="nearest")
        sig = D2[:, EYES, 1].mean(1); amp = np.abs(sig - np.median(sig)); ev = []
        for i in np.argsort(-amp):
            if amp[i] < 0.3 * amp.max(): break
            if all(abs(i - j) > 8 for j in ev): ev.append(int(i))
        c = ev[0]; win = D2[max(0, c - 6):c + 7][:, EYES]          # the strongest real blink, ±6 frames
        for j in EYES: D[:, j] = 0
        for at in a.blink_at:                                      # place it where the planner wants it
            s0 = int(at * d.get("output_fps", 25)) - 6
            for q in range(len(win)):
                if 0 <= s0 + q < len(M): D[s0 + q, EYES] = win[q]
        print(f"parpadeo real copiado de {a.eyes_from} (cuadro {c}) en {a.blink_at} s")
    for i, m in enumerate(M):
        m["exp"] = (e0 + D[i][None] * w[None]).astype(np.float32)
        if a.head != 1.0:
            Rrel = np.array(m["R"])[0] @ R0[0].T
            m["R"] = (scale_rotation(Rrel, a.head) @ R0[0])[None].astype(np.float32)
            m["t"] = (t0 + (np.array(m["t"]) - t0) * a.head).astype(np.float32)
    if "c_lip_lst" in d and a.lips == 0:
        d["c_lip_lst"] = [d["c_lip_lst"][0]] * len(d["c_lip_lst"])
    pickle.dump(d, open(a.out, "wb"))
    print(f"{a.out}: {len(M)} cuadros; labios×{a.lips}, ojos×{a.eyes}, resto×{a.exp}, cabeza×{a.head}")


if __name__ == "__main__":
    main()
