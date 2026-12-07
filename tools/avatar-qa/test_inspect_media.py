#!/usr/bin/env python3
"""Tests of inspect_media.py with synthetic files (made here with ffmpeg; nothing private).
    python3 -m unittest -v tools/avatar-qa/test_inspect_media.py"""
import os, subprocess, sys, tempfile, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from inspect_media import inspect

D = tempfile.mkdtemp()
def ff(*a): subprocess.run(["ffmpeg", "-v", "error", "-y", *a], check=True)
def path(n): return os.path.join(D, n)


class Inspect(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        ff("-f", "lavfi", "-i", "testsrc=size=320x240:rate=25:duration=4", "-f", "lavfi", "-i", "sine=f=440:duration=4:sample_rate=48000",
           "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path("ok.mp4"))
        # audio starting 200 ms late
        ff("-i", path("ok.mp4"), "-itsoffset", "0.2", "-i", path("ok.mp4"), "-map", "0:v", "-map", "1:a", "-c", "copy", path("late.mp4"))
        # variable frame rate: drop every 3rd frame keeping timestamps
        ff("-i", path("ok.mp4"), "-vf", "select='not(eq(mod(n\\,3)\\,2))'", "-fps_mode", "vfr", "-c:v", "libx264", "-c:a", "copy", path("vfr.mp4"))
        # silent video (no audio), 44.1 kHz audio, and a corrupt file
        ff("-i", path("ok.mp4"), "-an", "-c", "copy", path("mute.mp4"))
        ff("-i", path("ok.mp4"), "-c:v", "copy", "-ar", "44100", "-c:a", "aac", path("441.mp4"))
        open(path("corrupt.mp4"), "wb").write(open(path("ok.mp4"), "rb").read()[:3000])

    def test_clean(self):
        r = inspect(path("ok.mp4")); self.assertEqual(r["problems"], []); self.assertAlmostEqual(r["fps_measured"], 25, places=1)
    def test_audio_late(self):
        r = inspect(path("late.mp4")); self.assertGreaterEqual(r["audio_start_offset_ms"], 150)
        self.assertTrue(any("audio empieza" in p for p in r["problems"]))
    def test_vfr(self):
        r = inspect(path("vfr.mp4")); self.assertTrue(any("VFR" in p for p in r["problems"]), r)
    def test_no_audio(self):
        r = inspect(path("mute.mp4")); self.assertIn("no hay audio", r["warnings"])
    def test_sample_rate(self):
        self.assertEqual(inspect(path("441.mp4"))["audio_sample_rate"], 44100)
    def test_corrupt(self):
        with self.assertRaises(Exception): inspect(path("corrupt.mp4"))


if __name__ == "__main__":
    unittest.main()
