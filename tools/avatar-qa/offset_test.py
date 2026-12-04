#!/usr/bin/env python3
"""AxiomAI — does our lip-sync offset meter find KNOWN offsets? (Master prompt §4.4 Lab C / §5.4 P0)

    python3 tools/avatar-qa/offset_test.py clip.mp4 [--shifts -5 -2 -1 1 2 5] [--json out.json]

The picture is never touched. A copy of the clip is made with the audio moved by k frames (k > 0: audio LATER,
so the mouth is EARLY relative to the voice; k < 0: audio earlier). lipsync_metrics.analyze measures each copy.
The meter is valid only if (measured − measured_on_original) equals −k frames with the right sign. Reported:
error per shift (ms), sign right/wrong, and the meter's resolution (1 frame = 40 ms at 25 fps; it searches ±8).
"""
import argparse, json, os, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "avatar-neural"))


def shifted(src, k, fps, out):
    ms = abs(k) * 1000 / fps
    dur = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src],
                         capture_output=True, text=True).stdout.strip()
    if k > 0:   # audio later: pad silence at the start, keep length
        af = f"adelay={ms:.0f}:all=1,atrim=0:{dur}"
    else:       # audio earlier: drop the first ms, pad at the end
        af = f"atrim=start={ms / 1000:.3f},asetpts=PTS-STARTPTS,apad,atrim=0:{dur}"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-c:v", "copy", "-af", af, "-c:a", "aac", "-b:a", "192k", out], check=True)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("clip"); ap.add_argument("--shifts", type=int, nargs="*", default=[-5, -2, -1, 1, 2, 5])
    ap.add_argument("--fps", type=int, default=25); ap.add_argument("--text"); ap.add_argument("--json")
    a = ap.parse_args()
    from lipsync_metrics import analyze
    base = analyze(a.clip, fps=a.fps, text=a.text)
    if "error" in base: print(json.dumps(base)); sys.exit(2)
    rows, tmp = [], tempfile.mkdtemp()
    for k in a.shifts:
        f = os.path.join(tmp, f"s{k}.mp4"); shifted(a.clip, k, a.fps, f)
        r = analyze(f, fps=a.fps, text=a.text)
        got = (r["lag_ms"] - base["lag_ms"]); want = -k * 1000 / a.fps
        rows.append({"shift_frames": k, "expected_ms": round(want), "measured_ms": round(got), "error_ms": round(got - want),
                     "sign_ok": (got < 0) == (want < 0) and got != 0, "corr": r["corr"]})
    out = {"clip": os.path.basename(a.clip), "baseline_lag_ms": base["lag_ms"], "baseline_corr": base["corr"], "fps": a.fps,
           "shifts": rows, "sign_ok": sum(r["sign_ok"] for r in rows), "n": len(rows),
           "mean_abs_error_ms": round(sum(abs(r["error_ms"]) for r in rows) / len(rows), 1),
           "within_1_frame": sum(abs(r["error_ms"]) <= 1000 / a.fps for r in rows)}
    print(json.dumps(out, ensure_ascii=False, indent=1))
    if a.json: json.dump(out, open(a.json, "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
