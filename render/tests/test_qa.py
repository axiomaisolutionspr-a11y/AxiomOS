"""Tests for the QA cycle-1 additions (CPU only, no models downloaded):
re-render planning, splicing, Spanish letter→phone rules, CTC alignment, audit helpers, job defaults.

    python3 -m pytest render/tests -q
"""
import json, os, subprocess, sys

import numpy as np
import pytest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "qa")); sys.path.insert(0, os.path.join(HERE, "..", "worker"))
import audit, phonemes, segments, run_job  # noqa: E402


def test_count_cycles_ignores_small_wiggles():
    assert audit.count_cycles(np.array([.1, .11, .1, .11, .1]), 0.05) == 0
    assert audit.count_cycles(np.array([.02, .2, .02, .2, .02]), 0.05) == 2


def test_best_lag_finds_a_known_delay():
    rng = np.random.default_rng(0); db = rng.normal(-30, 10, 300)
    gap = np.r_[np.zeros(3), (db[:-3] + 60) / 100]          # mouth follows the voice 3 frames late
    assert audit.best_lag(db, gap, 25)["lag_frames"] == 3


def test_plan_merges_pads_and_keeps_minimum_length():
    rep = {"frames": 250, "fps": 25, "flags": [
        {"type": "mouth_left_open", "start_s": 1.0, "end_s": 1.2}, {"type": "mouth_jump", "start_s": 1.5, "end_s": 1.6},
        {"type": "mouth_left_open", "start_s": 8.0, "end_s": 8.1}, {"type": "blink_rate", "start_s": 4, "end_s": 5}]}
    w = segments.plan(rep, pad=0.4, min_len=1.0)["windows"]
    assert [(x["start_s"], x["end_s"]) for x in w] == [(0.6, 2.0), (7.55, 8.55)]
    assert w[0]["reasons"] == ["mouth_jump", "mouth_left_open"]


@pytest.mark.parametrize("word,phones", [
    ("hola", ["o", "l", "a"]),                       # silent h
    ("quieres", ["k", "i", "e", "ɾ", "e", "s"]),     # qu
    ("citas", ["s", "i", "t", "a", "s"]),            # seseo
    ("llamadas", ["ʝ", "a", "m", "a", "d", "a", "s"]),
    ("verlo", ["b", "e", "ɾ", "l", "o"]),            # v = /b/
    ("hoy", ["o", "i"]),
])
def test_spanish_letters_to_phones(word, phones):
    assert [p for p, _, _ in phonemes.letters_to_phones(word)] == phones


def test_ctc_align_orders_tokens():
    T, C = 12, 4; em = np.full((T, C), -10.0); em[:, 0] = -0.1      # blank everywhere ...
    for t, c in ((2, 1), (3, 1), (6, 2), (9, 3)): em[t, c] = -0.01     # ... except where tokens are spoken
    spans = phonemes.ctc_align(em, [1, 2, 3])
    assert [s[0] for s in spans] == [0, 1, 2] and spans[0][1] <= 2 < spans[1][1] <= 6 < spans[2][1] <= 9


def test_job_defaults_include_cycle1_fixes(tmp_path):
    (tmp_path / "f.jpg").write_bytes(b"x")
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono", "-t", "1", str(tmp_path / "v.wav")], check=True)
    (tmp_path / "job.json").write_text(json.dumps({"job_id": "t1", "image": "f.jpg", "audio": "v.wav"}))
    job = run_job.load_job(str(tmp_path))
    assert job["interpolate"] is True and "teeth showing" in job["negative_prompt"]
    assert "lips rest gently closed" in run_job.DEFAULT_PROMPT


def test_splice_keeps_length_and_audio(tmp_path):
    base, patch, out = (str(tmp_path / n) for n in ("b.mp4", "p.mp4", "o.mp4"))
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=red:s=64x64:r=25:d=2", "-f", "lavfi",
                    "-i", "sine=f=440:d=2", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", base], check=True)
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=blue:s=64x64:r=25:d=0.4",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", patch], check=True)
    r = segments.splice(base, patch, 0.8, out, fade=2)
    assert r == {"frames_replaced": 10, "start_frame": 20, "fade_frames": 2}
    frames, _ = segments.read_frames(out)
    assert len(frames) == 50 and frames[25][..., 0].mean() > 150 and frames[5][..., 2].mean() > 150  # BGR
    streams = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", out],
                             capture_output=True, text=True).stdout.split()
    assert "audio" in streams


def test_align_video_delays_picture_when_it_runs_early(tmp_path):
    """offset < 0 (picture ahead of the voice, Wan2.2-S2V ≈ −0.24 s) → picture delayed, first frame held."""
    import subprocess, sys, os
    sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "worker"))
    import post
    src = tmp_path / "src.mp4"; dst = tmp_path / "dst.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=64x64:rate=25:duration=2",
                    "-pix_fmt", "yuv420p", str(src)], check=True)
    post.align_video(str(src), str(dst), -0.24)
    n = lambda p: int(subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-select_streams", "v",
                                      "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", p],
                                     capture_output=True, text=True).stdout.strip())
    assert n(str(dst)) == n(str(src)) + 6        # 0.24 s at 25 fps
    post.align_video(str(src), str(tmp_path / "cut.mp4"), 0.24)
    assert n(str(tmp_path / "cut.mp4")) == n(str(src)) - 6


def test_review_wer_reports_where_a_repeated_short_word_was_lost():
    import importlib.util, os
    spec = importlib.util.spec_from_file_location("review", os.path.join(os.path.dirname(__file__), "../../tools/video-engine/review.py"))
    rv = importlib.util.module_from_spec(spec); spec.loader.exec_module(rv)
    w, missed = rv.wer("Hola, soy Axira. Escríbenos y pruébame en tu negocio en San Juan.",
                       "Hola, soy Aksira. Escríbenos y pruebame tu negocio en San Juan.")
    assert round(w, 3) == round(1 / 12, 3)          # "Aksira" counts as "Axira"; only one "en" is missing
    assert missed and missed[0].startswith("en → (falta)") and "pruebame en tu" in missed[0]
