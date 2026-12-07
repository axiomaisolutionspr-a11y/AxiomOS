#!/usr/bin/env python3
"""AxiomAI — put a talking avatar video in another set (office, hotel, outdoors…), on CPU.

    python3 tools/video-scenes/composite.py avatar.mp4 fondo.png salida.mp4 [--blur 7 --push 0.04 --match 0.3 --side center]

Steps per frame (all with commercial-use licenses: MediaPipe Apache 2.0 + OpenCV):
  1. person matte with MediaPipe Selfie Multiclass (hair, skin, clothes) → soft alpha, smoothed in time
     (no flicker) and with the edge pulled in 1–2 px so the old wall does not show as a halo
  2. background: the set image filled to the frame, blurred like a lens at f/2.8 (presenter in focus,
     set out of focus) and a slow camera push-in so the shot is not a frozen photo
  3. light match: the person's colors are moved a little toward the set's average light (--match), and a
     "light wrap" lets the set's light spill over the edges of hair and shoulders, as a real camera does
  4. the original audio is kept
"""
import argparse, json, os, subprocess
import numpy as np
import cv2

SEG = os.environ.get("SEGMENTER", "/home/claude/models/mediapipe/selfie_multiclass_256x256.tflite")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video"); ap.add_argument("background"); ap.add_argument("out")
    ap.add_argument("--blur", type=float, default=7.0); ap.add_argument("--push", type=float, default=0.04)
    ap.add_argument("--match", type=float, default=0.3); ap.add_argument("--wrap", type=float, default=0.35)
    ap.add_argument("--fps", type=int, default=25)
    a = ap.parse_args()
    info = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", a.video], capture_output=True, text=True).stdout)
    W, H = info["streams"][0]["width"], info["streams"][0]["height"]
    dur = float(info["format"]["duration"]); n = int(dur * a.fps)
    adur = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=duration", "-of", "csv=p=0", a.video], capture_output=True, text=True).stdout.strip()
    # exact length = the audio's. "-shortest" with a copied audio stream cut the last video frames (audit: audio 145 ms
    # longer than the picture); the last frame is held if the picture is shorter.
    tail = ["-af", "apad", "-t", adur] if adur else []

    bg0 = cv2.imread(a.background)
    s = max(W / bg0.shape[1], H / bg0.shape[0]) * (1 + a.push + 0.01)
    bg0 = cv2.resize(bg0, (int(bg0.shape[1] * s) + 1, int(bg0.shape[0] * s) + 1), interpolation=cv2.INTER_LANCZOS4)
    bgb = cv2.GaussianBlur(bg0, (0, 0), a.blur).astype(np.float32)
    bg_lab = cv2.cvtColor(bgb.astype(np.uint8), cv2.COLOR_BGR2LAB).reshape(-1, 3).mean(0)

    import mediapipe as mp
    from mediapipe.tasks.python import vision, BaseOptions
    seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=SEG),
                                                                                 running_mode=vision.RunningMode.VIDEO, output_confidence_masks=True))
    dec = subprocess.Popen(["ffmpeg", "-v", "error", "-i", a.video, "-r", str(a.fps), "-pix_fmt", "bgr24", "-f", "rawvideo", "-"], stdout=subprocess.PIPE)
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(a.fps), "-i", "-",
                            "-i", a.video, "-map", "0:v", "-map", "1:a?", "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-pix_fmt", "yuv420p",
                            "-vf", "tpad=stop_mode=clone:stop_duration=1", "-c:a", "aac", "-b:a", "192k", *tail, a.out], stdin=subprocess.PIPE)
    prev = None; i = 0; fl = W * H * 3
    while True:
        buf = dec.stdout.read(fl)
        if len(buf) < fl: break
        f = np.frombuffer(buf, np.uint8).reshape(H, W, 3)
        r = seg.segment_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(f, cv2.COLOR_BGR2RGB)), i * 40)
        alpha = 1.0 - r.confidence_masks[0].numpy_view()  # category 0 = background
        alpha = cv2.resize(alpha, (W, H), interpolation=cv2.INTER_LINEAR)
        alpha = alpha if prev is None else 0.6 * alpha + 0.4 * prev  # temporal smoothing: no edge flicker
        prev = alpha
        m = np.clip((alpha - 0.35) / 0.4, 0, 1)                         # tighten the soft edge
        m = cv2.erode(m, np.ones((3, 3), np.uint8), iterations=1)       # pull edge in: no halo of the old wall
        m = cv2.GaussianBlur(m, (0, 0), 1.6)[..., None]
        # set with a slow push-in (zoom from 1.00 to 1+push over the clip), centered
        t = i / max(1, n - 1); z = 1 + a.push * t
        bh, bw = bgb.shape[:2]; cw, ch = int(W * (1 + a.push) / z), int(H * (1 + a.push) / z)
        cw, ch = min(cw, bw), min(ch, bh); x0, y0 = (bw - cw) // 2, (bh - ch) // 2
        bg = cv2.resize(bgb[y0:y0 + ch, x0:x0 + cw], (W, H), interpolation=cv2.INTER_LINEAR)
        p = f.astype(np.float32)
        if a.match > 0:  # move the person's light/color a little toward the set
            lab = cv2.cvtColor(f, cv2.COLOR_BGR2LAB).astype(np.float32)
            pl = lab[m[..., 0] > 0.5].mean(0) if (m > 0.5).any() else bg_lab
            lab += (bg_lab - pl) * np.array([a.match * 0.5, a.match, a.match], np.float32)
            p = cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR).astype(np.float32)
        if a.wrap > 0:  # light wrap: set light spilling onto the edges
            edge = np.clip(cv2.GaussianBlur(1 - m[..., 0], (0, 0), 6) * m[..., 0] * 2.0, 0, 1)[..., None]
            p = p * (1 - edge * a.wrap) + cv2.GaussianBlur(bg, (0, 0), 10) * (edge * a.wrap)
        out = p * m + bg * (1 - m)
        enc.stdin.write(np.clip(out, 0, 255).astype(np.uint8).tobytes())
        i += 1
    enc.stdin.close(); enc.wait(); dec.wait()
    print(json.dumps({"out": a.out, "frames": i}))


if __name__ == "__main__":
    main()
