#!/usr/bin/env python3
"""Join a talking-avatar body clip with the AxiomAI end card so audio and video end together.

usage: finish.py BODY.mp4 CARD.png OUT.mp4 [--card-s 1.5] [--xfade 0.4]
The card is a separate frame (the presenter is never under the logo). Total length is rounded to whole
frames and the audio is padded/trimmed to exactly that length, so both tracks report the same duration.
"""
import argparse, json, subprocess

def dur(p, sel):
    o = subprocess.run(["ffprobe", "-v", "error", "-select_streams", sel, "-show_entries", "stream=duration,r_frame_rate",
                        "-of", "json", p], capture_output=True, text=True).stdout
    return json.loads(o)["streams"][0]

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("body"); ap.add_argument("card"); ap.add_argument("out")
    ap.add_argument("--card-s", type=float, default=1.5); ap.add_argument("--xfade", type=float, default=0.4)
    a = ap.parse_args()
    v = dur(a.body, "v:0"); n, d = map(int, v["r_frame_rate"].split("/")); fps = n / d
    body = round(float(v["duration"]) * fps) / fps
    total = round((body + a.card_s) * fps) / fps           # whole frames
    off = body - a.xfade
    fc = (f"[1:v]loop=loop=-1:size=1:start=0,fps={fps},format=yuv420p,trim=duration={a.card_s + a.xfade},setpts=PTS-STARTPTS[c];"
          f"[0:v]fps={fps},format=yuv420p[b];[b][c]xfade=transition=fadeblack:duration={a.xfade}:offset={off},trim=duration={total}[v];"
          f"[0:a]aresample=48000,apad,atrim=duration={total},afade=t=out:st={total - 0.3}:d=0.3[a]")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", a.body, "-loop", "1", "-i", a.card, "-filter_complex", fc,
                    "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-crf", "14", "-preset", "slow", "-pix_fmt", "yuv420p",
                    "-r", str(fps), "-c:a", "aac", "-b:a", "192k", "-t", str(total), "-movflags", "+faststart", a.out], check=True)
    print(json.dumps({"out": a.out, "target_s": total, "video_s": float(dur(a.out, "v:0")["duration"]),
                      "audio_s": float(dur(a.out, "a:0")["duration"])}))

if __name__ == "__main__":
    main()
