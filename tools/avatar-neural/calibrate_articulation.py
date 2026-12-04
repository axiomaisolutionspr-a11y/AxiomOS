#!/usr/bin/env python3
"""AxiomAI — learn how much a character really opens the mouth (supervised regression on her own video).

    python3 tools/avatar-neural/calibrate_articulation.py --real real.mp4 --generated self_recon.mp4 [--out calib.json]

`generated` = the lip-sync engine run on the SAME video with its OWN audio (self-reconstruction), so every
frame has a ground truth: what the real person's mouth did. From those pairs:
  * ground-truth sync: lag (ms) between generated and real mouth opening, and their correlation;
  * a linear model  real_opening ≈ a · generated_opening + b, fitted with L2 loss and ridge regularisation
    toward the identity (a=1, b=0):  cost = Σ(y − a·x − b)² + λ·[(a−1)² + b²·100]
    (Harvard CS50 AI, week 4 "Learning": regression, L2 loss, cost = loss + λ·complexity);
  * k-fold cross-validation over contiguous time blocks (k=5; frames next to each other are not independent,
    so random folds would leak): the calibration is accepted only if its held-out loss beats "no calibration".
The result (gain a, bias b) is used by mouth_retrieval.py --open-gain/--open-bias: the MuseTalk opening is
mapped to the person's real opening scale before searching the library of her real mouths.
"""
import argparse, json, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from mouth_retrieval import probe, stream, detector  # noqa: E402

PAIRS = [(13, 14), (82, 87), (312, 317)]


def openings(video):
    w, h, _, _ = probe(video); det = detector(); out = []
    for f in stream(video, w, h):
        P = det(f)
        out.append(np.nan if P is None else np.mean([np.linalg.norm(P[u] - P[l]) for u, l in PAIRS]) / np.linalg.norm(P[234] - P[454]))
    return np.array(out)


def fit(x, y, lam):
    # minimise Σ(y-ax-b)² + lam[(a-1)² + 100 b²]  → 2×2 normal equations
    A = np.array([[np.sum(x * x) + lam, np.sum(x)], [np.sum(x), len(x) + 100 * lam]])
    r = np.array([np.sum(x * y) + lam, np.sum(y)])
    return np.linalg.solve(A, r)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--real", required=True); ap.add_argument("--generated", required=True)
    ap.add_argument("--out"); ap.add_argument("--k", type=int, default=5); ap.add_argument("--fps", type=int, default=25)
    a = ap.parse_args()
    y, x = openings(a.real), openings(a.generated)
    n = min(len(x), len(y)); x, y = x[:n], y[:n]
    ok = ~(np.isnan(x) | np.isnan(y)); x, y = x[ok], y[ok]; n = len(x)

    # ground-truth sync (± 8 frames)
    def corr(u, v): return float(np.corrcoef(u, v)[0, 1])
    lags = {d: corr(x[max(0, d):n + min(0, d)], y[max(0, -d):n - max(0, d)]) for d in range(-8, 9)}
    best = max(lags, key=lags.get)

    folds = np.array_split(np.arange(n), a.k); res = {}
    for lam in (0.0, 0.01, 0.1, 1.0):
        loss_fit = loss_id = 0.0
        for f in folds:
            tr = np.setdiff1d(np.arange(n), f)
            ga, gb = fit(x[tr], y[tr], lam)
            loss_fit += np.sum((y[f] - ga * x[f] - gb) ** 2); loss_id += np.sum((y[f] - x[f]) ** 2)
        res[lam] = (loss_fit / n, loss_id / n)
    lam = min(res, key=lambda l: res[l][0]); ga, gb = fit(x, y, lam)
    accepted = res[lam][0] < res[lam][1]

    # Lesson (measured 3-dic-2026): least squares predicts the MOST LIKELY opening for a frame and, with
    # correlation < 1, shrinks the slope toward 0 ("regression dilution": slope = r·σy/σx). For animation we
    # need the right AMOUNT of motion, i.e. the same distribution as the real person → moment matching
    # (a = σy/σx, b = μy − a·μx), judged on held-out folds with a distribution loss (mean |quantile error|).
    qs = np.linspace(5, 95, 19)
    def qloss(yt, yp): return float(np.mean(np.abs(np.percentile(yt, qs) - np.percentile(yp, qs))))
    dl = {"identity": 0.0, "ridge": 0.0, "moments": 0.0}
    for f in folds:
        tr = np.setdiff1d(np.arange(n), f)
        ra, rb = fit(x[tr], y[tr], lam); ma = y[tr].std() / max(1e-6, x[tr].std()); mb = y[tr].mean() - ma * x[tr].mean()
        dl["identity"] += qloss(y[f], x[f]) / len(folds); dl["ridge"] += qloss(y[f], ra * x[f] + rb) / len(folds)
        dl["moments"] += qloss(y[f], ma * x[f] + mb) / len(folds)
    method = min(dl, key=dl.get)
    if method == "moments":
        ga = y.std() / max(1e-6, x.std()); gb = y.mean() - ga * x.mean(); accepted = True
    elif method == "identity":
        accepted = False
    out = {"frames": int(n), "gt_lag_ms": int(best * 1000 / a.fps), "gt_corr_at_lag": round(lags[best], 3), "gt_corr_at_0": round(lags[0], 3),
           "real_range": round(float(np.percentile(y, 95) - np.percentile(y, 5)), 4), "generated_range": round(float(np.percentile(x, 95) - np.percentile(x, 5)), 4),
           "lambda": lam, "gain": round(float(ga), 3), "bias": round(float(gb), 4),
           "cv_mse_calibrated": float(f"{res[lam][0]:.3e}"), "cv_mse_identity": float(f"{res[lam][1]:.3e}"),
           "cv_quantile_loss": {k: round(v, 5) for k, v in dl.items()}, "method": method, "accepted": bool(accepted)}
    if not accepted: out.update(gain=1.0, bias=0.0)
    print(json.dumps(out))
    if a.out: json.dump(out, open(a.out, "w"), indent=1)


if __name__ == "__main__":
    main()
