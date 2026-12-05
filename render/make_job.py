#!/usr/bin/env python3
"""Package a render job folder: the worker scripts + logo + job.json + the presenter photo and voice.

    python3 render/make_job.py --id axira-demo-001 --image cara.jpg --audio voz.wav \
        [--quality premium|economico] [--size 1080x1920] [--prompt "..."] [--no-brand] [--out /tmp/jobs]

The resulting folder is uploaded to Google Drive as-is, then restored into /workspace/job/ on the GPU box with
Vast "Cloud sync → Restore from Cloud" (see render/README.md). Validates the job with the same rules the worker uses.
"""
import argparse, json, os, shutil, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__)); WORKER = os.path.join(HERE, "worker")
sys.path.insert(0, WORKER)
import run_job  # noqa: E402

WORKER_FILES = ("bootstrap.sh", "run_job.py", "wan_generate.py", "post.py", "av_offset.py", "face_landmarker.task",
                "lipsync.sh", "powered-by-logo.webp", "scene.py")
QA_FILES = ("audit.py",)  # from render/qa — copied flat next to the worker scripts


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--id", required=True); ap.add_argument("--image", required=True); ap.add_argument("--audio", required=True)
    ap.add_argument("--quality", default="premium", choices=sorted(run_job.QUALITY)); ap.add_argument("--size", default="1080x1920")
    ap.add_argument("--prompt", default=run_job.DEFAULT_PROMPT); ap.add_argument("--seed", type=int, default=1247)
    ap.add_argument("--no-brand", action="store_true"); ap.add_argument("--lipsync", action="store_true"); ap.add_argument("--out", default="/tmp/axiomai-jobs")
    a = ap.parse_args(argv)
    d = os.path.join(a.out, a.id); shutil.rmtree(d, ignore_errors=True); os.makedirs(d)
    for f in WORKER_FILES: shutil.copy(os.path.join(WORKER, f), d)
    for f in QA_FILES: shutil.copy(os.path.join(HERE, "qa", f), d)
    img = "presentador" + os.path.splitext(a.image)[1].lower(); shutil.copy(a.image, os.path.join(d, img))
    # voice as 16 kHz mono WAV: what Wan's wav2vec expects; also normalizes odd formats (m4a, mp3, ogg)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", a.audio, "-ac", "1", "-ar", "16000", os.path.join(d, "voz.wav")], check=True)
    # delivery copy at 48 kHz: the 16 kHz file cuts everything above 8 kHz (sibilants, breath, "air" of the voice)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", a.audio, "-ac", "1", "-ar", "48000", os.path.join(d, "voz_hq.wav")], check=True)
    job = {"job_id": a.id, "image": img, "audio": "voz.wav", "audio_hq": "voz_hq.wav", "prompt": a.prompt, "quality": a.quality,
           "size": a.size, "brand": not a.no_brand, "seed": a.seed, "lipsync": a.lipsync}
    with open(os.path.join(d, "job.json"), "w", encoding="utf-8") as f: json.dump(job, f, indent=2, ensure_ascii=False)
    job = run_job.load_job(d)
    secs = run_job.audio_seconds(os.path.join(d, "voz.wav"))
    print(json.dumps({"folder": d, "files": sorted(os.listdir(d)), "audio_seconds": round(secs, 1),
                      "estimate": run_job.estimate(job, secs)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
