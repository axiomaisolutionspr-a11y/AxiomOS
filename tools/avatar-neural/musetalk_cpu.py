#!/usr/bin/env python3
"""AxiomAI — neural lip sync on CPU (MuseTalk 1.5) over a real, authorized video of the person.

    python3 tools/avatar-neural/musetalk_cpu.py --video persona.mp4 --audio voz.wav --out salida.mp4 \
        [--models ~/models/musetalk] [--fps 25] [--batch 4] [--retouch 1.0] [--max-frames N]

The person's real video gives the head, eyes, body and expressions; MuseTalk regenerates only the lower
face (mouth and jaw) for the new audio. Our own pieces replace the heavy upstream preprocessing:
  - MediaPipe Face Landmarker (Apache 2.0) instead of DWPose + S3FD: crop box with MuseTalk's convention
    (top = nose point − (chin − nose point), sides = cheek edges, bottom = chin + margin), smoothed in time.
  - Our own feathered jaw/mouth mask from the landmarks instead of the BiSeNet face parser.
Weights (downloaded by tools/avatar-neural/get_models.sh): MuseTalk 1.5 UNet (code MIT, model "any purpose,
even commercially"; trained on HDTF + private data → confirm commercialization), sd-vae-ft-mse (MIT),
whisper-tiny (Apache 2.0). Video frames are cycled forward/backward when the audio is longer.
"""
import argparse, os, subprocess, sys, time, json
import numpy as np
import cv2
import torch

HERE = os.path.dirname(os.path.abspath(__file__))
VENDOR = os.environ.get("MUSETALK_SRC") or next((p for p in [os.path.expanduser("~/vendor/MuseTalk"), "/home/claude/vendor/MuseTalk"] if os.path.isdir(p)), "")
sys.path.insert(0, VENDOR)

# MediaPipe face mesh indices
CHIN, NOSE_A, NOSE_B, CHEEK_L, CHEEK_R = 152, 195, 5, 234, 454
JAW = [234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323, 454]
LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185]
UNDER_NOSE = [454, 352, 425, 280, 2, 50, 205, 123, 234]  # cheek line just under the nose (closes the polygon)


def frames_of(video, fps, limit=0):
    p = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:stream_side_data=rotation",
                        "-of", "json", video], capture_output=True, text=True)
    info = json.loads(p.stdout)["streams"][0]
    w, h = info["width"], info["height"]
    rot = abs(int((info.get("side_data_list") or [{}])[0].get("rotation", 0) or 0))
    if rot in (90, 270):
        w, h = h, w
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", video, "-r", str(fps), *(["-frames:v", str(limit)] if limit else []), "-pix_fmt", "bgr24", "-f", "rawvideo", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, h, w, 3)


def landmarks(frames, model):
    import mediapipe as mp
    from mediapipe.tasks.python import vision, BaseOptions
    lm = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=model), running_mode=vision.RunningMode.VIDEO, num_faces=1))
    out, last = [], None
    for i, f in enumerate(frames):
        r = lm.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(f, cv2.COLOR_BGR2RGB)), int(i * 40))
        if r.face_landmarks:
            h, w = f.shape[:2]
            last = np.array([[p.x * w, p.y * h] for p in r.face_landmarks[0]], np.float32)
        out.append(last)
    first = next((x for x in out if x is not None), None)
    if first is None:
        sys.exit("No se encontró la cara en el video.")
    return [x if x is not None else first for x in out]


def smooth(a, k=2):
    """Centered moving average over time (k frames each side): steady crop = steady mouth."""
    a = np.asarray(a, np.float32)
    pad = np.pad(a, ((k, k),) + ((0, 0),) * (a.ndim - 1), mode="edge")
    return np.stack([pad[i:i + 2 * k + 1].mean(0) for i in range(len(a))])


def boxes_from(L, h, w, margin, top="bridge"):
    b = []
    for p in L:
        # top edge of the crop: MuseTalk docs — closer to the mouth gives the audio more weight (wider opening)
        nose = (p[NOSE_A] + p[NOSE_B]) / 2 if top == "bridge" else p[4]
        chin_y = p[CHIN][1]
        d = chin_y - nose[1]
        x1, x2 = p[CHEEK_L][0], p[CHEEK_R][0]
        b.append([min(x1, x2), max(0, nose[1] - d), max(x1, x2), min(h, chin_y + margin)])
    b = smooth(b, 2)
    return [[int(max(0, x1)), int(max(0, y1)), int(min(w, x2)), int(min(h, y2))] for x1, y1, x2, y2 in b]


def mouth_mask(shape, p, feather):
    poly = np.array([p[i] for i in JAW] + [p[i] for i in UNDER_NOSE], np.int32)
    m = np.zeros(shape[:2], np.float32)
    cv2.fillPoly(m, [poly], 1.0)
    m = cv2.erode(m, np.ones((3, 3), np.uint8), iterations=max(1, int(feather / 3)))
    return cv2.GaussianBlur(m, (0, 0), feather)[..., None]


@torch.no_grad()
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--video", required=True); ap.add_argument("--audio", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--models", default=os.environ.get("MUSETALK_MODELS", "/home/claude/models/musetalk"))
    ap.add_argument("--landmarker", default=os.environ.get("FACE_LANDMARKER", "/home/claude/models/mediapipe/face_landmarker.task"))
    ap.add_argument("--fps", type=int, default=25); ap.add_argument("--batch", type=int, default=4)
    ap.add_argument("--margin", type=int, default=10); ap.add_argument("--retouch", type=float, default=0.0)
    ap.add_argument("--max-frames", type=int, default=0);
    ap.add_argument("--ref-mode", choices=["self", "closed"], default="closed", help="closed: reference = pose-matched closed-mouth frame (stops the source's own speech leaking in)");
    ap.add_argument("--text", help="what the audio says: enables lip closure on p/b/m/v from our forced aligner");
    ap.add_argument("--lang", default="es");
    ap.add_argument("--beard", type=float, default=0.0, help="0–1: bearded characters — regenerate only a tight zone around the lips so the beard below is kept (MuseTalk paints skin there)");
    ap.add_argument("--labial-close", type=float, default=0.85, help="0–1 how firmly the lips close on p/b/m/v");
    ap.add_argument("--smooth", type=float, default=0.5, help="0–1 temporal smoothing of the generated mouth latents (single-frame generation jitters; real speech is ~2x steadier)");
    ap.add_argument("--top", choices=["bridge", "tip"], default="bridge", help="crop top: nose bridge (default) or nose tip (more mouth movement)");
    ap.add_argument("--pause-close", type=float, default=1.0, help="0–1: in silences ≥160 ms, ease the mouth into the closed reference (the model alone leaves it half open)");
    ap.add_argument("--blend", choices=["v2", "v3"], default="v3", help="v3: no tone/texture from the source inside the mouth zone"); ap.add_argument("--hq", action="store_true", help="full VAE decoder (10x slower)");
    ap.add_argument("--cache", default=os.environ.get("NEURAL_CACHE", os.path.expanduser("~/.cache/axiomai-neural"))); ap.add_argument("--threads", type=int, default=os.cpu_count() or 2)
    a = ap.parse_args()
    torch.set_num_threads(a.threads)
    t0 = time.time()

    from musetalk.models.unet import PositionalEncoding
    from musetalk.models.vae import VAE
    from musetalk.utils.audio_processor import AudioProcessor
    from transformers import WhisperModel

    dev = torch.device("cpu")
    vae = VAE(model_path=os.path.join(a.models, "sd-vae"))
    # load the 3.4 GB UNet straight from disk (mmap + assign): one copy in memory, not two
    from diffusers import UNet2DConditionModel
    cfg = json.load(open(os.path.join(a.models, "musetalkV15", "musetalk.json")))
    with torch.device("meta"):
        model = UNet2DConditionModel(**cfg)
    sd = torch.load(os.path.join(a.models, "musetalkV15", "unet.pth"), map_location="cpu", mmap=True, weights_only=True)
    model.load_state_dict(sd, assign=True); model.eval()
    unet = type("U", (), {"model": model})()
    pe = PositionalEncoding(d_model=384)
    tiny = None
    if not a.hq:
        from diffusers import AutoencoderTiny
        tiny = AutoencoderTiny.from_pretrained(os.path.join(a.models, "taesd")).eval()
    ap_ = AudioProcessor(feature_extractor_path=os.path.join(a.models, "whisper"))
    whisper = WhisperModel.from_pretrained(os.path.join(a.models, "whisper")).eval()
    feats, n_samples = ap_.get_audio_feature(a.audio)
    chunks = ap_.get_whisper_chunk(feats, dev, torch.float32, whisper, n_samples, fps=a.fps, audio_padding_length_left=2, audio_padding_length_right=2)
    n_out = len(chunks) if not a.max_frames else min(len(chunks), a.max_frames)
    print(f"modelos y audio listos en {time.time() - t0:.1f}s; cuadros a generar: {n_out}", flush=True)

    # per-character cache: landmarks, crop boxes and VAE latents of the source video are computed once
    import hashlib
    st = os.stat(a.video)
    key = hashlib.sha1(f"{os.path.abspath(a.video)}|{st.st_size}|{st.st_mtime_ns}|{a.fps}|{a.margin}|{a.top}|v2".encode()).hexdigest()[:16]
    cdir = os.path.join(a.cache, key); os.makedirs(cdir, exist_ok=True)
    frames = frames_of(a.video, a.fps, 300)  # ≤12 s of source, cycled back and forth
    n_src = min(len(frames), n_out)
    h, w = frames.shape[1:3]
    cf = os.path.join(cdir, "prep.pt")
    prep = torch.load(cf, weights_only=False) if os.path.exists(cf) else None
    if prep is None or len(prep["lat"]) < n_src:
        L = landmarks(frames, a.landmarker)
        L = list(smooth(np.stack(L), 1))
        boxes = boxes_from(L, h, w, a.margin, a.top)
        lat = []
        for f, (x1, y1, x2, y2) in zip(frames, boxes):
            crop = cv2.resize(f[y1:y2, x1:x2], (256, 256), interpolation=cv2.INTER_LANCZOS4)
            lat.append(vae.get_latents_for_unet(crop))
        torch.save({"L": np.stack(L), "boxes": boxes, "lat": lat}, cf)
        print(f"video del personaje preparado y guardado en caché ({len(lat)} cuadros) en {time.time() - t0:.1f}s", flush=True)
    else:
        L, boxes, lat = list(prep["L"]), prep["boxes"], prep["lat"]
        print(f"video del personaje desde la caché en {time.time() - t0:.1f}s", flush=True)
    # all cached source frames stay available as closed-mouth references; only the first n_src are played

    # reference frames: the source person was already talking; using each frame as its own reference lets that
    # old mouth rhythm leak into the result (measured: corr 0.68 with the source mouth on Axira). Use instead,
    # for every frame, the closed-mouth frame with the most similar head pose.
    ref_of = list(range(len(L)))
    if a.ref_mode == "closed":
        Ls = np.stack(L)
        fwid = np.linalg.norm(Ls[:, 234] - Ls[:, 454], axis=1)
        opening = np.mean([np.linalg.norm(Ls[:, u] - Ls[:, l], axis=1) for u, l in [(13, 14), (82, 87), (312, 317)]], 0) / fwid
        # closed AND relaxed: rounded lips (o/u) also have a small gap, so require a normal mouth width too
        width = np.linalg.norm(Ls[:, 61] - Ls[:, 291], axis=1) / fwid
        closed = np.where((opening <= np.percentile(opening, 30)) & (width >= np.percentile(width, 45)))[0]
        if len(closed) < 5:
            closed = np.where(opening <= np.percentile(opening, 25))[0]
        POSE = [33, 263, 1, 61, 291, 199, 234, 454, 10, 152]
        def pose(p):
            q = p[POSE] - p[POSE].mean(0); return (q / (np.linalg.norm(q) + 1e-9)).ravel()
        PC = np.stack([pose(Ls[c]) for c in closed])
        ref_of = [int(closed[np.argmin(np.linalg.norm(PC - pose(Ls[k]), axis=1))]) for k in range(len(L))]
        print(f"referencias con boca cerrada: {len(closed)} cuadros candidatos", flush=True)

    order = list(range(n_src)) + list(range(n_src - 1, -1, -1))  # forward, then backward
    retouch = None
    if a.retouch > 0:
        sys.path.insert(0, os.path.join(HERE, "..", "avatar-builder"))
        from retouch import retouch as retouch

    # silences: per-frame weight 0..1 (≥4 silent frames = 160 ms), with 80 ms ramps so the mouth eases shut
    import librosa
    wav, _ = librosa.load(a.audio, sr=16000, mono=True)
    hop = 16000 // a.fps
    rms = np.array([np.sqrt(np.mean(wav[i * hop:(i + 1) * hop] ** 2) + 1e-12) for i in range(n_out)])
    db = 20 * np.log10(rms + 1e-6); sil = db < (np.percentile(db, 95) - 32)
    wsil = np.zeros(n_out, np.float32); i = 0
    while i < n_out:
        if sil[i]:
            j = i
            while j < n_out and sil[j]: j += 1
            if j - i >= 4: wsil[i + 1:j - 1] = 1.0
            i = j
        else: i += 1
    wsil = np.clip(np.convolve(np.pad(wsil, 2, mode="edge"), np.ones(5) / 5, "valid"), 0, 1) * a.pause_close
    print(f"silencios: {int((wsil > 0.5).sum())} cuadros con la boca cerrada a propósito", flush=True)
    # p/b/m/v: the model (256 px, ~200 ms audio window) often skips the brief lip contact; close the lips at the
    # aligned time of each labial (≈ the phone span, ramp in/out over one frame each side)
    if a.text:
        al = json.loads(subprocess.run(["node", os.path.join(HERE, "align_phones.mjs"), a.audio, a.text, a.lang], capture_output=True, text=True).stdout or "{}")
        nl = 0
        for ph in al.get("phones", []):
            if ph["cls"] != "L": continue
            c0, c1 = ph["start"] / 1000 * a.fps, ph["end"] / 1000 * a.fps
            for f in range(max(0, int(c0) - 1), min(n_out, int(np.ceil(c1)) + 1)):
                core = c0 <= f + 0.5 <= c1
                wsil[f] = max(wsil[f], a.labial_close * (1.0 if core else 0.5))
            nl += 1
        print(f"labiales (p/b/m/v) con cierre de labios: {nl}", flush=True)

    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", str(a.fps), "-i", "-",
                            "-i", a.audio, "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p",
                            "-c:a", "aac", "-b:a", "160k", "-shortest", a.out], stdin=subprocess.PIPE)
    t1 = time.time()
    # pass 1: every mouth latent (cheap to keep: 4×32×32 per frame) — pass 2 smooths them in time, then decodes
    preds = []
    for s in range(0, n_out, a.batch):
        idx = [order[i % len(order)] for i in range(s, min(n_out, s + a.batch))]
        audio = pe(chunks[s:s + len(idx)])
        latb = torch.cat([torch.cat([lat[k][:, :4], lat[ref_of[k]][:, 4:]], 1) for k in idx], 0)
        preds.append(unet.model(latb, torch.tensor([0]), encoder_hidden_states=audio).sample)
    P_ = torch.cat(preds, 0)
    if a.smooth > 0 and len(P_) > 2:  # centered [w, 1, w] kernel, w grows with --smooth (0.5 → 0.25/0.5/0.25)
        sw = a.smooth / 2
        pad = torch.cat([P_[:1], P_, P_[-1:]], 0)
        P_ = (sw * pad[:-2] + (1 - 2 * sw) * pad[1:-1] + sw * pad[2:])
    print(f"bocas generadas en {time.time() - t1:.1f}s", flush=True)
    for s in range(0, n_out, a.batch):
        idx = [order[i % len(order)] for i in range(s, min(n_out, s + a.batch))]
        pred = P_[s:s + len(idx)]
        # pauses and p/b/m: move toward the closed reference INSIDE the latent space (one coherent mouth is decoded);
        # crossfading two decoded mouths in pixels gave a double, blurry mouth in the transitions
        wv = torch.tensor([float(wsil[s + j]) if s + j < len(wsil) else 0.0 for j in range(len(idx))]).view(-1, 1, 1, 1)
        if wv.max() > 0.01:
            closed_lat = torch.cat([lat[ref_of[k]][:, 4:] for k in idx], 0)
            pred = pred * (1 - wv) + closed_lat * wv
        if a.hq:
            faces = vae.decode_latents(pred)  # BGR uint8, 256×256
        else:  # TAESD (MIT): same latent space, ~10x faster; its slight tone shift is removed below
            x = tiny.decode(pred).sample.clamp(-1, 1)
            faces = ((x + 1) * 127.5).permute(0, 2, 3, 1).numpy().astype(np.uint8)[..., ::-1]
        for j_, (k, face) in enumerate(zip(idx, faces)):
            M_ = None
            x1, y1, x2, y2 = boxes[k]

            fw, fh = x2 - x1, y2 - y1
            # work only on a region around the face (fast), never on the whole 1080×1920 frame
            rx1, ry1 = max(0, x1 - fw // 3), max(0, y1 - fh // 3)
            rx2, ry2 = min(w, x2 + fw // 3), min(h, y2 + fh // 4)
            frame = frames[k].copy()
            o = frame[ry1:ry2, rx1:rx2].astype(np.float32)
            g = o.copy()
            g[y1 - ry1:y2 - ry1, x1 - rx1:x2 - rx1] = cv2.resize(face.astype(np.uint8), (fw, fh), interpolation=cv2.INTER_LANCZOS4)
            P = L[k] - np.array([rx1, ry1], np.float32)
            m = mouth_mask(o.shape, P, max(4, fw * 0.035))
            if a.beard > 0:
                lc_ = P[[61, 291]].mean(0); mw_ = np.linalg.norm(P[61] - P[291])
                t_ = P[0][1] - 0.12 * mw_; b_ = P[17][1] + (0.45 - 0.25 * a.beard) * mw_
                tz = np.zeros(o.shape[:2], np.float32)
                cv2.ellipse(tz, (int(lc_[0]), int((t_ + b_) / 2)), (int(mw_ * 0.66), int((b_ - t_) / 2)), 0, 0, 360, 1.0, -1)
                tz = cv2.GaussianBlur(tz, (0, 0), max(2.0, fw * 0.018))[..., None]
                m = m * (1 - a.beard) + np.minimum(m, tz) * a.beard
            lips = np.zeros(o.shape[:2], np.float32)
            cv2.fillPoly(lips, [np.array([P[i] for i in LIPS], np.int32)], 1.0)
            if a.blend == "v3":
                # mouth zone = where EITHER the source mouth or the generated mouth can be: lips of the source frame
                # plus the jaw-opening area below them. Inside it nothing comes from the source (no leak).
                z = np.zeros(o.shape[:2], np.float32)
                lc = P[[61, 291]].mean(0); mw = np.linalg.norm(P[61] - P[291])
                top = P[0][1] - 0.15 * mw; bot = P[17][1] + 0.55 * mw
                cv2.ellipse(z, (int(lc[0]), int((top + bot) / 2)), (int(mw * 0.72), int((bot - top) / 2)), 0, 0, 360, 1.0, -1)
                lips = np.maximum(lips, z)
                lips = cv2.GaussianBlur(lips, (0, 0), fw * 0.03)[..., None]
                skin = 1 - np.clip(lips * 1.3, 0, 1)
            else:
                # v2: protect only the lips themselves (+ a thin margin)
                lips = cv2.GaussianBlur(cv2.dilate(lips, np.ones((3, 3), np.uint8), iterations=max(1, int(fw * 0.02))), (0, 0), fw * 0.015)[..., None]
                skin = 1 - np.clip(lips * 1.2, 0, 1)
            # 1) tone: broad light and color (low frequencies) come from the real frame on the skin, so the
            #    regenerated area never looks grayer or flatter; the mouth keeps the model's own tone
            sL = max(6.0, fw * 0.10)
            lo_g, lo_o = cv2.GaussianBlur(g, (0, 0), sL), cv2.GaussianBlur(o, (0, 0), sL)
            g = g + (lo_o - lo_g) * (skin if a.blend == "v3" else np.maximum(skin, 0.6))
            ring = (m[..., 0] > 0.15) & (m[..., 0] < 0.7) & (lips[..., 0] < 0.2)
            if ring.any():  # residual shift around the lips
                g = g + ((o[ring].mean(0) - g[ring].mean(0)) * (1 - skin))
            # 2) texture: model works at 256 px and smooths the beard/skin → real fine detail back
            sig = max(1.5, fw * 0.006)
            detail = o - cv2.GaussianBlur(o, (0, 0), sig)
            if a.blend == "v3":
                # around the mouth the detail comes from the closed-mouth REFERENCE frame aligned to this pose:
                # same beard and pores, but no trace of the source's own speech (no visible smooth patch either)
                c = ref_of[k]; Pc = L[c] - np.array([rx1, ry1], np.float32)
                STAB = [1, 4, 5, 195, 98, 327, 234, 454, 33, 263, 50, 280]
                M_, _ = cv2.estimateAffinePartial2D(Pc[STAB], P[STAB])
                if M_ is not None:
                    rf = cv2.warpAffine(frames[c].astype(np.float32), M_ @ np.array([[1, 0, -rx1], [0, 1, -ry1], [0, 0, 1]], np.float32),
                                        (o.shape[1], o.shape[0]), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
                    rdetail = rf - cv2.GaussianBlur(rf, (0, 0), sig)
                    # lips themselves (source lips ∪ reference lips, small margin): no borrowed detail at all
                    lp = np.zeros(o.shape[:2], np.float32)
                    cv2.fillPoly(lp, [np.array([P[i] for i in LIPS], np.int32)], 1.0)
                    Pw = (np.c_[Pc, np.ones(len(Pc))] @ M_.T)
                    cv2.fillPoly(lp, [np.array([Pw[i] for i in LIPS], np.int32)], 1.0)
                    lp = cv2.GaussianBlur(cv2.dilate(lp, np.ones((3, 3), np.uint8), iterations=max(1, int(fw * 0.015))), (0, 0), fw * 0.012)[..., None]
                    zone = 1 - skin
                    # tone inside the mouth zone from the closed reference (no leak, no pale ring at the edge);
                    # outside it, tone was already taken from the real frame
                    g = g + (cv2.GaussianBlur(rf, (0, 0), sL) - cv2.GaussianBlur(g, (0, 0), sL)) * zone * (1 - np.clip(lp * 1.2, 0, 1) * 0.5)
                    g = g + detail * 0.9 * skin + rdetail * 0.85 * zone * (1 - np.clip(lp * 1.2, 0, 1))
                    # lips: the 256 px model renders them soft and a bit too pink → match their color to the real
                    # (reference) lips and sharpen a little, only inside the lips
                    lm_ = lp[..., 0] > 0.5
                    if lm_.sum() > 20:
                        g_lab = cv2.cvtColor(np.clip(g, 0, 255).astype(np.uint8), cv2.COLOR_BGR2LAB).astype(np.float32)
                        r_lab = cv2.cvtColor(np.clip(rf, 0, 255).astype(np.uint8), cv2.COLOR_BGR2LAB).astype(np.float32)
                        for ch in (1, 2):  # chroma only: keep the model's light/shadow (open mouth, teeth)
                            g_lab[..., ch] += (r_lab[..., ch][lm_].mean() - g_lab[..., ch][lm_].mean()) * lp[..., 0] * 0.8
                        g2 = cv2.cvtColor(np.clip(g_lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR).astype(np.float32)
                        g2 = g2 + (g2 - cv2.GaussianBlur(g2, (0, 0), max(1.2, fw * 0.004))) * 0.6
                        g = g * (1 - lp) + g2 * lp
                else:
                    g = g + detail * 0.9 * skin
            else:
                g = g + detail * (0.25 + 0.65 * skin)
            comp = o * (1 - m) + g * m
            # listening / long pauses: the REAL closed-mouth frame (aligned to this pose) over the whole lower face,
            # so the source's lowered jaw cannot show as a double chin at the mask edge
            wk = float(wsil[s + j_]) if s + j_ < len(wsil) else 0.0
            if wk > 0.01 and a.blend == "v3" and M_ is not None:
                big = np.zeros(o.shape[:2], np.float32)
                jaw = np.array([P[i] for i in JAW], np.float32)
                cx_, cy_ = jaw.mean(0); jaw = (jaw - [cx_, cy_]) * [1.06, 1.12] + [cx_, cy_]  # a bit beyond the jaw line
                cv2.fillPoly(big, [np.r_[jaw, np.array([P[i] for i in UNDER_NOSE], np.float32)].astype(np.int32)], 1.0)
                big = cv2.GaussianBlur(big, (0, 0), fw * 0.05)[..., None]
                rr = rf + (cv2.GaussianBlur(o, (0, 0), sL) - cv2.GaussianBlur(rf, (0, 0), sL)) * 0.7  # same light as now
                comp = comp * (1 - big * wk) + rr * (big * wk)
            comp = np.clip(comp, 0, 255).astype(np.uint8)
            if retouch:
                fx = min(P[CHEEK_L][0], P[CHEEK_R][0]); fs = abs(P[CHEEK_R][0] - P[CHEEK_L][0])
                comp = retouch(comp, fx, P[10][1], fs, lines=a.retouch, smooth=0.5 * a.retouch)
            frame[ry1:ry2, rx1:rx2] = comp
            comp = frame
            enc.stdin.write(comp.tobytes())
        done = min(n_out, s + a.batch)
        if done % (a.batch * 10) == 0 or done == n_out:
            el = time.time() - t1
            print(f"{done}/{n_out} cuadros · {el / done:.2f}s por cuadro", flush=True)
    enc.stdin.close(); enc.wait()
    print(json.dumps({"out": a.out, "frames": n_out, "fps": a.fps, "seconds": round(time.time() - t0, 1), "s_per_frame": round((time.time() - t1) / n_out, 2)}))


if __name__ == "__main__":
    main()
