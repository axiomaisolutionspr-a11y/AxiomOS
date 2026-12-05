#!/usr/bin/env python3
"""AxiomAI — technical review of a finished video against its production plan.

    python3 tools/video-engine/review.py video.mp4 plan.json [--json out.json] [--asr small|off]

Every check is measured on the file, nothing is assumed:
  format     resolution / fps match the plan's format
  duracion   real length vs. the sum of the planned scenes
  volumen    integrated loudness (EBU R128) −16…−12 LUFS for social, true peak ≤ −1 dBTP
  negro      black stretches ≥ 0.5 s (blackdetect)
  congelado  frozen picture ≥ 2.5 s (freezedetect) — a talking shot that freezes reads as broken
  silencios  silences ≥ 1.2 s inside the video (silencedetect)
  dicción    speech recognized (faster-whisper) vs. the script: word error rate and the words that were missed
             (catches TTS mispronunciations, cut lines, wrong order). Not a lip-sync measure: that is SyncNet,
             run on the GPU shots (tools/avatar-qa/syncnet_windows.py).
Verdict per check: ok | aviso | falla. Spanish messages (they go to the user).
"""
import argparse, json, re, subprocess, sys, unicodedata

FORMATS = {"16:9": (1920, 1080), "9:16": (1080, 1920), "1:1": (1080, 1080), "4:5": (1080, 1350)}


def run(cmd):
    return subprocess.run(cmd, capture_output=True, text=True)


def probe(path):
    j = json.loads(run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height,r_frame_rate:format=duration", "-of", "json", path]).stdout)
    v = next(s for s in j["streams"] if s["codec_type"] == "video")
    n, d = v["r_frame_rate"].split("/")
    return {"w": v["width"], "h": v["height"], "fps": round(float(n) / float(d), 2), "dur": float(j["format"]["duration"]),
            "audio": any(s["codec_type"] == "audio" for s in j["streams"])}


def filt(path, vf=None, af=None):
    cmd = ["ffmpeg", "-hide_banner", "-nostats", "-i", path]
    cmd += ["-vf", vf, "-an"] if vf else ["-af", af, "-vn"]
    return run(cmd + ["-f", "null", "-"]).stderr


def norm(s):
    s = unicodedata.normalize("NFD", s.lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.findall(r"[a-z0-9ñ]+", s)


def wer(ref, hyp):
    r, h = norm(ref), norm(hyp)
    d = list(range(len(h) + 1))
    for i in range(1, len(r) + 1):
        prev, d[0] = d[0], i
        for j in range(1, len(h) + 1):
            cur = d[j]
            d[j] = min(d[j] + 1, d[j - 1] + 1, prev + (r[i - 1] != h[j - 1]))
            prev = cur
    missed = [w for w in dict.fromkeys(r) if w not in set(h)]
    return (d[len(h)] / max(1, len(r))), missed


ASR = """
import subprocess, sys
import numpy as np
from faster_whisper import WhisperModel
# decode with ffmpeg (not PyAV: its API changes between versions and breaks faster-whisper's own decoder)
pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", sys.argv[1], "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True, check=True).stdout
m = WhisperModel(sys.argv[3], device="cpu", compute_type="int8")
segs, _ = m.transcribe(np.frombuffer(pcm, np.float32), language=sys.argv[2], vad_filter=True, beam_size=1)
print(" ".join(s.text for s in segs).strip())
"""


def transcribe(video, lang, model):
    """faster-whisper in this Python, or in AXIOM_ASR_PYTHON (a venv where it works) when the system one breaks"""
    import os
    pys = [sys.executable] + [p for p in (os.environ.get("AXIOM_ASR_PYTHON"), "/home/claude/venvs/cbx/bin/python") if p and os.path.exists(p)]
    err = ""
    for py in dict.fromkeys(pys):
        r = subprocess.run([py, "-c", ASR, video, lang, model], capture_output=True, text=True)
        if r.returncode == 0: return r.stdout.strip()
        err = r.stderr.strip().splitlines()[-1] if r.stderr.strip() else "sin detalle"
    raise RuntimeError(err)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video"); ap.add_argument("plan"); ap.add_argument("--json"); ap.add_argument("--asr", default="small")
    a = ap.parse_args()
    plan = json.load(open(a.plan, encoding="utf-8"))
    info = probe(a.video); checks = []
    add = lambda k, v, msg, **x: checks.append({"check": k, "verdict": v, "msg": msg, **x})

    W, H = FORMATS.get(plan.get("format"), (info["w"], info["h"]))
    add("formato", "ok" if (info["w"], info["h"]) == (W, H) else "falla", f"{info['w']}×{info['h']} a {info['fps']} fps (plan {W}×{H}).")
    planned = sum(float(s.get("seconds", 0)) for s in plan.get("scenes", []))
    diff = info["dur"] - planned
    add("duracion", "ok" if abs(diff) <= max(2, planned * 0.12) else "aviso", f"{info['dur']:.1f} s reales frente a {planned:.1f} s del plan ({diff:+.1f} s).", seconds=round(info["dur"], 2))

    if info["audio"]:
        e = filt(a.video, af="ebur128=peak=true")
        I = re.findall(r"I:\s+(-?[\d.]+) LUFS", e); TP = re.findall(r"Peak:\s+(-?[\d.]+) dBFS", e)
        lufs = float(I[-1]) if I else None; tp = float(TP[-1]) if TP else None
        v = "ok" if lufs is not None and -16 <= lufs <= -12 and (tp is None or tp <= -1.0) else "aviso"
        add("volumen", v, f"{lufs} LUFS integrados, pico real {tp} dBTP (meta −14 LUFS, pico ≤ −1).", lufs=lufs, true_peak=tp)
        sil = re.findall(r"silence_start: ([\d.]+)[\s\S]*?silence_end: ([\d.]+)", filt(a.video, af="silencedetect=noise=-40dB:d=1.2"))
        inner = [(round(float(s), 1), round(float(t), 1)) for s, t in sil if float(s) > 0.5 and float(t) < info["dur"] - 0.5]
        add("silencios", "ok" if not inner else "aviso", "Sin silencios largos." if not inner else f"Silencios de más de 1.2 s en {inner}.", spans=inner)
    else:
        add("volumen", "falla", "El video no tiene audio.")

    blk = re.findall(r"black_start:([\d.]+) black_end:([\d.]+)", filt(a.video, vf="blackdetect=d=0.5:pix_th=0.08"))
    add("negro", "ok" if not blk else "falla", "Sin tramos en negro." if not blk else f"Tramos en negro: {[(round(float(s),1), round(float(t),1)) for s, t in blk]}.")
    frz = re.findall(r"freeze_start: ([\d.]+)[\s\S]*?freeze_end: ([\d.]+)", filt(a.video, vf="freezedetect=n=0.002:d=2.5"))
    add("congelado", "ok" if not frz else "aviso", "Sin imagen congelada." if not frz else f"Imagen congelada en {[(round(float(s),1), round(float(t),1)) for s, t in frz]} (¿plano fijo o falta movimiento?).")

    if a.asr != "off" and info["audio"]:
        try:
            heard = transcribe(a.video, plan.get("lang", "es"), a.asr)
            script = " ".join(" ".join([*(d.get("line", "") for d in s.get("dialogue", [])), s.get("narration", "")]) for s in plan.get("scenes", []))
            w, missed = wer(script, heard)
            v = "ok" if w <= 0.12 else "aviso" if w <= 0.25 else "falla"
            add("diccion", v, f"Error de palabras {w:.0%} entre el guion y lo que se entiende al escucharlo." + (f" Palabras que no se entienden o faltan: {', '.join(missed[:15])}." if missed else ""), wer=round(w, 3), heard=heard, missed=missed)
        except Exception as e:  # ASR not installed: say so, never pretend
            add("diccion", "aviso", f"No se pudo transcribir para revisar la dicción ({str(e)[:120]}).")

    verdict = "falla" if any(c["verdict"] == "falla" for c in checks) else "aviso" if any(c["verdict"] == "aviso" for c in checks) else "ok"
    out = {"video": a.video, "verdict": verdict, "checks": checks, **info}
    if a.json: json.dump(out, open(a.json, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps({"verdict": verdict, "checks": [(c["check"], c["verdict"]) for c in checks]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
