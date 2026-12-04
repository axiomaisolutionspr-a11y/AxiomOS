#!/usr/bin/env python3
"""AxiomAI — measure the mouth/voice offset of a talking video and correct it if it is ≥ 1 frame.

    python3 tools/avatar-qa/fix_av_offset.py entrada.mp4 salida.mp4 [--text "guion"] [--max-ms 160]

The audio is the time reference (never moved). The lag comes from lipsync_metrics (cross-correlation of the
mouth opening with the speech envelope over ±320 ms). Positive lag = mouth late → the picture is advanced by
that many frames (first frames dropped, last frame held). Only corrected when the correlation at the best lag is
clearly better than at 0 (≥ 0.03), so noise never moves a video that is already in sync.
Measured case (3-dic-2026, Axira frontal): lag +80 ms, correlation 0.274 at 0 → 0.346 at +80 ms.
"""
import argparse, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "avatar-neural"))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("inp"); ap.add_argument("out")
    ap.add_argument("--text"); ap.add_argument("--lang", default="es"); ap.add_argument("--max-ms", type=int, default=160)
    ap.add_argument("--fps", type=int, default=25)
    a = ap.parse_args()
    from lipsync_metrics import analyze
    r = analyze(a.inp, fps=a.fps, text=a.text, lang=a.lang)
    lag, gain = int(r.get("lag_ms", 0)), float(r.get("corr", 0)) - float(r.get("corr_at_0", 0))
    frames = round(lag * a.fps / 1000)
    if frames == 0 or abs(lag) > a.max_ms or gain < 0.03:
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", a.inp, "-c", "copy", a.out], check=True)
        print(json.dumps({"out": a.out, "lag_ms": lag, "corr_gain": round(gain, 3), "shift_frames": 0})); return
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", a.inp], capture_output=True, text=True).stdout)
    if frames > 0:   # mouth late: drop the first frames, hold the last one
        vf = f"trim=start_frame={frames},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop={frames}"
    else:            # mouth early: hold the first frame
        vf = f"tpad=start_mode=clone:start={-frames}"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", a.inp, "-filter_complex", f"[0:v]{vf}[v]", "-map", "[v]", "-map", "0:a?",
                    "-c:v", "libx264", "-crf", "17", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "copy", "-t", f"{dur:.3f}", a.out], check=True)
    print(json.dumps({"out": a.out, "lag_ms": lag, "corr_gain": round(gain, 3), "shift_frames": frames}))


if __name__ == "__main__":
    main()
