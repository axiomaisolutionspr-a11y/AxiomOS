#!/usr/bin/env python3
"""AxiomAI — media timing inspector (master prompt §5.1 and Lab A). Read-only: never rewrites the file.

    python3 tools/avatar-qa/inspect_media.py video.mp4 [--json out.json]

Reports, per stream: codec, time_base, start_time, duration, r_frame_rate vs avg_frame_rate, sample rate; and
from the real frame timestamps: constant or variable frame rate (VFR), PTS going backwards, gaps, the audio
start offset relative to the video, and duration mismatch. Exit 0 = no problems, 1 = warnings, 2 = cannot read.
Problems are things that break lip sync silently: audio that starts later than the picture, VFR material
treated as 25 fps, timestamps that go back, audio and video of different length.
"""
import argparse, json, subprocess, sys
from fractions import Fraction


def probe(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", path], capture_output=True, text=True)
    if r.returncode != 0: raise ValueError(r.stderr.strip() or "ffprobe falló")
    return json.loads(r.stdout)


def frame_pts(path, kind="v"):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", f"{kind}:0", "-show_entries",
                        "packet=pts_time", "-of", "csv=p=0", path], capture_output=True, text=True)
    out = []
    for line in r.stdout.split():
        try: out.append(float(line.strip(",")))
        except ValueError: pass
    return out


def fr(x):
    try: return float(Fraction(x)) if x and x != "0/0" else None
    except (ValueError, ZeroDivisionError): return None


def inspect(path):
    p = probe(path)
    res = {"file": path, "format": p.get("format", {}).get("format_name"), "duration_s": float(p.get("format", {}).get("duration", 0) or 0),
           "streams": [], "problems": [], "warnings": []}
    v = next((s for s in p.get("streams", []) if s.get("codec_type") == "video"), None)
    a = next((s for s in p.get("streams", []) if s.get("codec_type") == "audio"), None)
    for s in p.get("streams", []):
        res["streams"].append({k: s.get(k) for k in ("index", "codec_type", "codec_name", "time_base", "start_time", "duration",
                                                    "r_frame_rate", "avg_frame_rate", "sample_rate", "channels", "width", "height", "nb_frames")})
    if not v: res["problems"].append("no hay video"); return res
    if not a: res["warnings"].append("no hay audio")
    rfr, afr = fr(v.get("r_frame_rate")), fr(v.get("avg_frame_rate"))
    res["fps_nominal"], res["fps_average"] = rfr, afr
    raw = frame_pts(path, "v"); pts = sorted(raw)
    if raw:
        back = sum(1 for i in range(1, len(raw)) if raw[i] < raw[i - 1])
        # packets are in decode order; B-frames make PTS non-monotonic there, so check the sorted (display) order
        d = [pts[i] - pts[i - 1] for i in range(1, len(pts))]
        if d:
            dm = sorted(d)[len(d) // 2]
            vfr = sum(1 for x in d if abs(x - dm) > 0.5 * dm) / len(d)
            res["frame_interval_ms_median"] = round(dm * 1000, 2)
            res["frame_interval_irregular_pct"] = round(100 * vfr, 2)
            res["fps_measured"] = round(1 / dm, 3) if dm > 0 else None
            if vfr > 0.01: res["problems"].append(f"frecuencia variable (VFR): {100 * vfr:.1f} % de intervalos distintos; usar PTS reales")
            gaps = [x for x in d if x > 1.5 * dm]
            if gaps: res["warnings"].append(f"{len(gaps)} saltos en el video (máx {max(gaps) * 1000:.0f} ms)")
            dup = sum(1 for x in d if x <= 0)
            if dup: res["problems"].append(f"{dup} cuadros con el mismo PTS o retrocediendo")
        res["packets_out_of_order_in_decode"] = back
    if rfr and afr and abs(rfr - afr) > 0.01: res["warnings"].append(f"fps nominal {rfr:.3f} ≠ promedio {afr:.3f}")
    if a:
        vs, as_ = float(v.get("start_time") or 0), float(a.get("start_time") or 0)
        res["audio_start_offset_ms"] = round((as_ - vs) * 1000, 1)
        if abs(as_ - vs) * 1000 >= 20: res["problems"].append(f"el audio empieza {1000 * (as_ - vs):+.0f} ms respecto al video")
        vd, ad = float(v.get("duration") or res["duration_s"]), float(a.get("duration") or res["duration_s"])
        res["av_duration_diff_ms"] = round((ad - vd) * 1000, 1)
        fpsv = res.get("fps_measured") or rfr or 25
        if abs(ad - vd) * 1000 > 1000 / fpsv: res["warnings"].append(f"audio y video difieren {1000 * (ad - vd):+.0f} ms de largo")
        res["audio_sample_rate"] = int(a.get("sample_rate") or 0)
    return res


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("video"); ap.add_argument("--json"); a = ap.parse_args()
    try: r = inspect(a.video)
    except Exception as ex:
        r = {"file": a.video, "error": str(ex)}; print(json.dumps(r, ensure_ascii=False)); sys.exit(2)
    print(json.dumps(r, ensure_ascii=False, indent=1))
    if a.json: json.dump(r, open(a.json, "w"), ensure_ascii=False, indent=1)
    sys.exit(1 if r["problems"] or r["warnings"] else 0)


if __name__ == "__main__":
    main()
