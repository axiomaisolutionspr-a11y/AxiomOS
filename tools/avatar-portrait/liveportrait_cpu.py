#!/usr/bin/env python3
"""AxiomAI — LivePortrait (KlingAIResearch, MIT code + MIT weights) on CPU, WITHOUT InsightFace.

    python3 tools/avatar-portrait/liveportrait_cpu.py --source cara_de_frente.png --driving movimiento_real.mp4 \
            --out salida.mp4 [--region all|pose|exp|eyes|lip] [--no-relative]

What it does: takes ONE authorized photo (e.g. Axira looking at the camera) and moves it with the head pose,
blinks, brows and expressions of a real recording (the "driving" video). With relative motion (default) only
the CHANGES of the driver are applied, so the identity and the frontal pose of the photo are kept.

Why the patch: upstream LivePortrait finds faces with InsightFace "buffalo_l", whose models are licensed for
non-commercial research only. Here that detector is replaced by MediaPipe Face Landmarker (Apache 2.0): we give
LivePortrait the 5 classic points (eyes, nose tip, mouth corners), and its own landmark model (landmark.onnx,
part of the MIT release) refines them. No InsightFace weights are downloaded or loaded.
Weights: huggingface.co/KlingTeam/LivePortrait (download with HF_HUB_DISABLE_XET=1; see SETUP_GUIDE.md).
"""
import argparse, os, sys, types
import numpy as np

LP = os.environ.get("LIVEPORTRAIT_SRC", os.path.expanduser("~/vendor/LivePortrait"))
if not os.path.isdir(LP): LP = "/home/claude/vendor/LivePortrait"
FL = os.environ.get("FACE_LANDMARKER", "/home/claude/models/mediapipe/face_landmarker.task")


class MediaPipeFaces:
    """Drop-in for LivePortrait's FaceAnalysisDIY: .get(img_bgr, ...) -> [obj with landmark_2d_106 (5×2)]."""
    def __init__(self, *a, **k):
        import mediapipe as mp
        from mediapipe.tasks.python import vision, BaseOptions
        self.mp = mp
        self.det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=FL), num_faces=4))
    def prepare(self, *a, **k): pass
    def warmup(self, *a, **k): pass
    def get(self, img_bgr, direction="large-small", max_face_num=0, **k):
        rgb = np.ascontiguousarray(img_bgr[..., ::-1])
        r = self.det.detect(self.mp.Image(image_format=self.mp.ImageFormat.SRGB, data=rgb))
        out = []
        h, w = rgb.shape[:2]
        for f in r.face_landmarks:
            P = np.array([[q.x * w, q.y * h] for q in f], np.float32)
            le, re = P[[33, 133]].mean(0), P[[362, 263]].mean(0)
            pts = np.stack([le, re, P[1], P[61], P[291]])  # insightface kps order: eyes, nose, mouth corners
            size = np.linalg.norm(P[234] - P[454])
            out.append(types.SimpleNamespace(landmark_2d_106=pts, kps=pts, size=size,
                                             bbox=np.r_[P.min(0), P.max(0)]))
        out.sort(key=lambda o: -o.size)  # "large-small": biggest face first
        return out[:max_face_num] if max_face_num else out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", required=True); ap.add_argument("--driving", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--region", default="all", choices=["all", "pose", "exp", "eyes", "lip"])
    ap.add_argument("--scale", type=float, default=2.8, help="crop size around the face (bigger = the paste edge falls on hair/background, not on the forehead)")
    ap.add_argument("--no-relative", action="store_true")
    ap.add_argument("--template-only", action="store_true", help="only extract the driving motion template (.pkl next to the driving video); minutes instead of the full render")
    ap.add_argument("--no-paste", action="store_true", help="output only the 512 face crop")
    a = ap.parse_args()
    a.source, a.driving, a.out = map(os.path.abspath, (a.source, a.driving, a.out))
    sys.path.insert(0, LP); os.chdir(LP)
    # ← the licence fix: the InsightFace wrapper module is never imported (so no buffalo_l weights, no onnx dep)
    fake = types.ModuleType("src.utils.face_analysis_diy"); fake.FaceAnalysisDIY = MediaPipeFaces
    sys.modules["src.utils.face_analysis_diy"] = fake
    import src.utils.cropper as cropper
    cropper.FaceAnalysisDIY = MediaPipeFaces
    from src.config.argument_config import ArgumentConfig
    from src.config.inference_config import InferenceConfig
    from src.config.crop_config import CropConfig
    from src.live_portrait_pipeline import LivePortraitPipeline

    def pick(cfg_cls, args):
        return cfg_cls(**{k: v for k, v in args.__dict__.items() if hasattr(cfg_cls, k)})
    args = ArgumentConfig()
    args.source = os.path.abspath(a.source); args.driving = os.path.abspath(a.driving)
    args.output_dir = os.path.dirname(os.path.abspath(a.out)) or "."
    args.flag_force_cpu = True; args.flag_use_half_precision = False
    args.flag_relative_motion = not a.no_relative
    args.animation_region = a.region
    args.flag_pasteback = not a.no_paste; args.flag_do_crop = True
    args.flag_crop_driving_video = True
    args.flag_eye_retargeting = False; args.flag_lip_retargeting = False
    args.flag_stitching = True
    args.scale = a.scale
    pipe = LivePortraitPipeline(inference_cfg=pick(InferenceConfig, args), crop_cfg=pick(CropConfig, args))
    if a.template_only:
        import src.live_portrait_pipeline as lpp
        class _Stop(Exception): pass
        real_dump = lpp.dump
        def dump_then_stop(wfp, obj):
            real_dump(wfp, obj); print(wfp); raise _Stop()
        lpp.dump = dump_then_stop
        try: pipe.execute(args)
        except _Stop: return
        return
    wfp, wfp_concat = pipe.execute(args)
    os.replace(wfp, os.path.abspath(a.out)) if os.path.abspath(wfp) != os.path.abspath(a.out) else None
    print(os.path.abspath(a.out))


if __name__ == "__main__":
    main()
