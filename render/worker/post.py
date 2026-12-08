#!/usr/bin/env python3
"""AxiomAI Video Studio — finishing pass for a generated talking-avatar clip.

    python3 post.py raw.mp4 voice.wav final.mp4 [--offset -0.24] [--size 1080x1920] [--no-brand] [--logo LOGO]

Steps (all ffmpeg, CPU only, a few seconds per minute of video):
  1. Re-mux the ORIGINAL voice with an offset: `--offset auto` (default) measures it per clip with av_offset.py
     and falls back to −0.24 s when the measurement is weak, the clip is short or MediaPipe is missing. Wan2.2-S2V output lags the voice by ~240 ms
     (measured 3 and 4-dic-2026: SyncNet offset −6 frames → 0 after −0.24 s, confidence 7.96 → 8.44).
  2. Upscale + center-crop to the delivery size (default vertical 1080×1920), lanczos.
  3. "Powered by AxiomAI" badge in the bottom-right corner (CEO rule: every AxiomAI product carries it).
  4. Loudness to −16 LUFS (social-media standard), H.264 CRF 18, AAC 192k, +faststart.
Prints a JSON line with what it did.
"""
import argparse, json, os, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_LOGO = os.path.join(HERE, "powered-by-logo.webp")


def probe(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration",
                          "-of", "json", path], capture_output=True, text=True, check=True).stdout
    j = json.loads(out); v = next((s for s in j["streams"] if s["codec_type"] == "video"), None)
    return {"w": v and v["width"], "h": v and v["height"], "dur": float(j["format"]["duration"])}


def make_badge(logo, out_png, width):
    """Badge = 'Powered by' text over the logo, translucent dark pill. PIL if present, else plain logo."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except ImportError:
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", logo, "-vf", f"scale={width}:-1", out_png], check=True)
        return
    from PIL import ImageFilter
    lg = Image.open(logo).convert("RGBA"); s = width / lg.width
    lg = lg.resize((width, int(lg.height * s)), Image.LANCZOS)
    # keep small lettering (SOLUTIONS) crisp after downscaling the official logo
    lg = lg.filter(ImageFilter.UnsharpMask(radius=1.2, percent=140, threshold=1))
    font = None
    for f in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf"):
        if os.path.exists(f): font = ImageFont.truetype(f, max(12, width // 7)); break
    font = font or ImageFont.load_default()
    txt = "Powered by"; tw, th = ImageDraw.Draw(lg).textbbox((0, 0), txt, font=font)[2:]
    pad = width // 12; W = max(width, tw) + 2 * pad; H = th + lg.height + 3 * pad
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, W - 1, H - 1), radius=pad * 2, fill=(4, 10, 26, 205))
    d.text(((W - tw) // 2, pad), txt, font=font, fill=(230, 241, 255, 235))
    im.alpha_composite(lg, ((W - lg.width) // 2, th + 2 * pad)); im.save(out_png)


FALLBACK_OFFSET = -0.24


def resolve_offset(raw, voice, spec):
    """Number → use it. 'auto' → measure; keep the fallback unless the measurement is trustworthy."""
    if spec != "auto": return float(spec), "fixed"
    try:
        if probe(raw)["dur"] < 8: return FALLBACK_OFFSET, "default (clip < 8 s)"
        # runs in its own interpreter (AV_PYTHON, e.g. a small venv with mediapipe) so it can't clash with Wan's deps
        py = os.environ.get("AV_PYTHON", sys.executable)
        r = subprocess.run([py, os.path.join(HERE, "av_offset.py"), raw, voice], capture_output=True, text=True,
                           timeout=600, check=True)
        m = json.loads(r.stdout.strip().splitlines()[-1])
        if m["corr"] >= 0.10 and m["corr"] - m["corr_at_zero"] >= 0.05: return m["offset_s"], f"measured (corr {m['corr']})"
        return FALLBACK_OFFSET, f"default (weak measurement, corr {m['corr']})"
    except Exception as e:  # no mediapipe / no model / no face → never block delivery
        return FALLBACK_OFFSET, f"default ({type(e).__name__})"


def align_video(src, dst, offset):
    """Shift the PICTURE so the whole face/body matches a voice that starts at 0 (used before a mouth-only pass).

    `offset` has the same meaning as --offset: < 0 means the picture runs ahead of the voice (Wan2.2-S2V: −0.24 s),
    so the picture is delayed by |offset| (first frame held); > 0 means it runs behind, so its start is cut.
    Lesson of 5-dic-2026: LatentSync re-times only the mouth; without this the lips matched the voice while the
    head, jaw, cheeks and body still moved 240 ms early, which reads as "voice and lips not coordinated".
    """
    if abs(offset) < 0.02:
        shutil.copy(src, dst); return
    vf = f"fps=25,tpad=start={round(-offset * 25)}:start_mode=clone" if offset < 0 else "fps=25,setpts=PTS-STARTPTS"
    pre = [] if offset < 0 else ["-ss", f"{offset:.3f}"]
    subprocess.run(["ffmpeg", "-v", "error", "-y"] + pre + ["-i", src, "-an", "-vf", vf, "-c:v", "libx264",
                    "-crf", "14", "-preset", "veryfast", "-pix_fmt", "yuv420p", dst], check=True)


def build_cmd(raw, voice, out, offset, size, badge_png, badge_from=None):
    W, H = size
    vf = (f"[0:v]scale={W}:{H}:force_original_aspect_ratio=increase:flags=lanczos,crop={W}:{H},setsar=1[v0]")
    inputs = ["-i", raw]
    # offset < 0 → voice starts earlier (skip its first |offset| s); > 0 → voice delayed
    if offset < 0: inputs += ["-ss", f"{-offset:.3f}", "-i", voice]
    else: inputs += ["-itsoffset", f"{offset:.3f}", "-i", voice]
    maps = "[v0]"
    if badge_png:
        inputs += ["-i", badge_png]; m = W // 30
        # badge_from = s: the seal shows only from that time on (the closing seconds), so it never covers the hands
        # while the presenter gestures (pr-004 review: the bottom-right seal hid her right hand in A and B)
        when = f":enable='gte(t,{badge_from:.2f})'" if badge_from else ""
        vf += f";[v0][2:v]overlay=W-w-{m}:H-h-{m}{when}[v1]"; maps = "[v1]"
    return (["ffmpeg", "-v", "error", "-y"] + inputs +
            ["-filter_complex", vf + ";[1:a]loudnorm=I=-16:TP=-1.5:LRA=11[a]", "-map", maps, "-map", "[a]",
             "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
             "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", "-movflags", "+faststart", out])


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("raw"); ap.add_argument("voice"); ap.add_argument("out")
    ap.add_argument("--offset", default="auto"); ap.add_argument("--size", default="1080x1920")
    ap.add_argument("--no-brand", action="store_true"); ap.add_argument("--logo", default=DEFAULT_LOGO)
    ap.add_argument("--badge-width", type=int, default=0, help="seal width in px (0 = W/6)")
    ap.add_argument("--brand-tail", type=float, default=0, help="show the seal only in the last N seconds (0 = whole video)")
    a = ap.parse_args(argv)
    W, H = (int(x) for x in a.size.lower().split("x"))
    tmp = tempfile.mkdtemp(prefix="axpost_"); badge = None
    try:
        if not a.no_brand:
            if not os.path.exists(a.logo): sys.exit(f"logo not found: {a.logo} (use --no-brand to skip)")
            badge = os.path.join(tmp, "badge.png"); make_badge(a.logo, badge, a.badge_width or max(120, W // 6))
        offset, how = resolve_offset(a.raw, a.voice, a.offset)
        tail_from = max(0.0, probe(a.raw)["dur"] - a.brand_tail) if a.brand_tail else None
        subprocess.run(build_cmd(a.raw, a.voice, a.out, offset, (W, H), badge, tail_from), check=True)
        info = {"out": a.out, "in": probe(a.raw), "final": probe(a.out), "offset_s": offset, "offset_from": how,
                "brand": bool(badge)}
        print(json.dumps(info)); return info
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
