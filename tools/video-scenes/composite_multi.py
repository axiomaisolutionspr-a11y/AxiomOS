#!/usr/bin/env python3
"""AxiomAI — two (or more) avatars in the same shot, sharing one set, with a dialogue soundtrack. CPU.

    python3 tools/video-scenes/composite_multi.py --bg fondo.png --audio mezcla.wav --out salida.mp4 \
        --person rolando.mp4:0.30:1.0:0.92 --person axira.mp4:0.72:1.0:0.80 [--size 1920x1080]

--person video:cx:bottom:height → horizontal center (0–1), bottom edge (0–1) and height (0–1 of the frame).
Each person video must already have its own lip sync on its own track (silence = listening with the mouth
closed: musetalk_cpu.py does that with --pause-close). Each is cut out with MediaPipe Selfie Multiclass,
light-matched to the set, edge-wrapped, and layered left→right. The set is blurred like a lens and gets a
slow push-in. Shot/reverse-shot cuts are the other way to show a dialogue (see docs/video-engine/ESCENAS.md).
"""
import argparse, json, os, subprocess
import numpy as np
import cv2

SEG = os.environ.get("SEGMENTER", "/home/claude/models/mediapipe/selfie_multiclass_256x256.tflite")


class Person:
    def __init__(self, spec, W, H, fps):
        v, cx, bottom, hh = spec.split(":"); self.video = v
        info = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", v], capture_output=True, text=True).stdout)
        self.w0, self.h0 = info["streams"][0]["width"], info["streams"][0]["height"]
        self.h = int(H * float(hh)); self.w = int(self.w0 * self.h / self.h0)
        self.x = int(W * float(cx) - self.w / 2); self.y = int(H * float(bottom) - self.h)
        self.dec = subprocess.Popen(["ffmpeg", "-v", "error", "-i", v, "-r", str(fps), "-vf", f"scale={self.w}:{self.h}:flags=lanczos", "-pix_fmt", "bgr24", "-f", "rawvideo", "-"], stdout=subprocess.PIPE)
        import mediapipe as mp
        from mediapipe.tasks.python import vision, BaseOptions
        self.mp = mp
        self.seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=SEG), running_mode=vision.RunningMode.VIDEO, output_confidence_masks=True))
        self.prev = None; self.last = None

    def frame(self, i):
        buf = self.dec.stdout.read(self.w * self.h * 3)
        if len(buf) < self.w * self.h * 3:
            return self.last  # shorter clip: hold the last frame
        f = np.frombuffer(buf, np.uint8).reshape(self.h, self.w, 3)
        r = self.seg.segment_for_video(self.mp.Image(image_format=self.mp.ImageFormat.SRGB, data=cv2.cvtColor(f, cv2.COLOR_BGR2RGB)), i * 40)
        al = cv2.resize(1.0 - r.confidence_masks[0].numpy_view(), (self.w, self.h))
        al = al if self.prev is None else 0.6 * al + 0.4 * self.prev; self.prev = al
        m = cv2.GaussianBlur(cv2.erode(np.clip((al - 0.35) / 0.4, 0, 1), np.ones((3, 3), np.uint8)), (0, 0), 1.6)
        self.last = (f, m); return self.last


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bg", required=True); ap.add_argument("--audio", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--person", action="append", required=True); ap.add_argument("--size", default="1920x1080")
    ap.add_argument("--fps", type=int, default=25); ap.add_argument("--blur", type=float, default=6.0)
    ap.add_argument("--match", type=float, default=0.3); ap.add_argument("--push", type=float, default=0.03)
    a = ap.parse_args()
    W, H = map(int, a.size.split("x"))
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", a.audio], capture_output=True, text=True).stdout)
    n = int(dur * a.fps)
    bg0 = cv2.imread(a.bg); s = max(W / bg0.shape[1], H / bg0.shape[0]) * (1 + a.push + 0.01)
    bgb = cv2.GaussianBlur(cv2.resize(bg0, (int(bg0.shape[1] * s) + 1, int(bg0.shape[0] * s) + 1), interpolation=cv2.INTER_LANCZOS4), (0, 0), a.blur).astype(np.float32)
    bg_lab = cv2.cvtColor(bgb.astype(np.uint8), cv2.COLOR_BGR2LAB).reshape(-1, 3).mean(0)
    people = [Person(p, W, H, a.fps) for p in a.person]
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(a.fps), "-i", "-", "-i", a.audio,
                            "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-shortest", a.out], stdin=subprocess.PIPE)
    for i in range(n):
        t = i / max(1, n - 1); z = 1 + a.push * t
        bh, bw = bgb.shape[:2]; cw, ch = min(bw, int(W * (1 + a.push) / z)), min(bh, int(H * (1 + a.push) / z))
        out = cv2.resize(bgb[(bh - ch) // 2:(bh - ch) // 2 + ch, (bw - cw) // 2:(bw - cw) // 2 + cw], (W, H)).astype(np.float32)
        for p in people:
            fm = p.frame(i)
            if fm is None: continue
            f, m = fm
            lab = cv2.cvtColor(f, cv2.COLOR_BGR2LAB).astype(np.float32)
            if (m > 0.5).any():
                lab += (bg_lab - lab[m > 0.5].mean(0)) * np.array([a.match * 0.5, a.match, a.match], np.float32)
            pf = cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR).astype(np.float32)
            x0, y0 = max(0, p.x), max(0, p.y); x1, y1 = min(W, p.x + p.w), min(H, p.y + p.h)
            sx, sy = x0 - p.x, y0 - p.y
            reg = out[y0:y1, x0:x1]; mm = m[sy:sy + (y1 - y0), sx:sx + (x1 - x0)][..., None]
            edge = np.clip(cv2.GaussianBlur(1 - mm[..., 0], (0, 0), 6) * mm[..., 0] * 2, 0, 1)[..., None]
            pp = pf[sy:sy + (y1 - y0), sx:sx + (x1 - x0)]
            pp = pp * (1 - edge * 0.35) + cv2.GaussianBlur(reg, (0, 0), 10) * edge * 0.35
            out[y0:y1, x0:x1] = pp * mm + reg * (1 - mm)
        enc.stdin.write(np.clip(out, 0, 255).astype(np.uint8).tobytes())
    enc.stdin.close(); enc.wait()
    print(json.dumps({"out": a.out, "frames": n, "people": len(people)}))


if __name__ == "__main__":
    main()
