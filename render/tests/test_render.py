"""Tests for the render worker that run on a laptop (no GPU): job validation, cost estimate, finishing pass.

    python3 -m pytest render/tests -q
"""
import json, os, subprocess, sys, wave

import pytest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "worker"))
import post  # noqa: E402
import run_job  # noqa: E402


def _wav(path, seconds=2.0, sr=16000):
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(b"\x00\x01" * int(sr * seconds))


def _job(tmp_path, **over):
    (tmp_path / "face.jpg").write_bytes(b"jpg"); _wav(str(tmp_path / "voz.wav"))
    job = {"job_id": "demo-1", "image": "face.jpg", "audio": "voz.wav", **over}
    (tmp_path / "job.json").write_text(json.dumps(job)); return tmp_path


def test_job_defaults(tmp_path):
    job = run_job.load_job(str(_job(tmp_path)))
    assert job["quality"] == "premium" and job["size"] == "1080x1920" and job["brand"] is True


@pytest.mark.parametrize("over,msg", [({"job_id": "../x"}, "job_id"), ({"quality": "ultra"}, "quality"),
                                      ({"audio": "missing.wav"}, "audio"), ({"size": "big"}, "size")])
def test_job_rejects_bad_input(tmp_path, over, msg):
    with pytest.raises(ValueError, match=msg):
        run_job.load_job(str(_job(tmp_path, **over)))


def test_estimate_matches_measured_speeds():
    # 60 s of 480p ≈ 117 s/s → ~1.9 h → about $2.2 at $1.10/h (measured $2.12 at $1.088/h on 4-dic-2026)
    e = run_job.estimate({"quality": "economico"}, 60)
    assert 1.9 < e["usd"] < 2.4
    assert run_job.estimate({"quality": "premium"}, 60)["usd"] > 3 * e["usd"] * 0.8


def test_build_cmd_offset_and_brand():
    cmd = post.build_cmd("raw.mp4", "v.wav", "out.mp4", -0.24, (1080, 1920), "badge.png")
    s = " ".join(cmd)
    assert "-ss 0.240 -i v.wav" in s and "overlay=" in s and "loudnorm" in s and "crop=1080:1920" in s
    s2 = " ".join(post.build_cmd("raw.mp4", "v.wav", "out.mp4", 0.1, (1920, 1080), None))
    assert "-itsoffset 0.100" in s2 and "overlay" not in s2


@pytest.mark.skipif(not os.path.exists(post.DEFAULT_LOGO), reason="logo not copied")
def test_post_end_to_end(tmp_path):
    raw, voice, out = str(tmp_path / "raw.mp4"), str(tmp_path / "v.wav"), str(tmp_path / "final.mp4")
    _wav(voice, 3.0)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=448x832:rate=16:duration=3",
                    "-pix_fmt", "yuv420p", raw], check=True)
    info = post.main([raw, voice, out, "--size", "540x960"])
    assert info["final"]["w"] == 540 and info["final"]["h"] == 960 and info["brand"]
    assert 2.5 < info["final"]["dur"] <= 3.05


def test_resolve_offset_fixed_and_fallback(tmp_path):
    import post
    assert post.resolve_offset("x.mp4", "y.wav", "-0.3") == (-0.3, "fixed")
    clip = tmp_path / "c.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=160x284:rate=16:duration=2",
                    "-f", "lavfi", "-i", "sine=frequency=300:duration=2", "-shortest", str(clip)], check=True)
    off, how = post.resolve_offset(str(clip), str(clip), "auto")
    assert off == post.FALLBACK_OFFSET and how.startswith("default")
