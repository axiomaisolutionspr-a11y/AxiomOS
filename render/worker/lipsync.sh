#!/usr/bin/env bash
# AxiomAI Video Studio — mouth re-sync pass with LatentSync 1.6 (ByteDance, Apache-2.0), 512 px mouth region.
#   bash lipsync.sh in_video.mp4 voice.wav out_video.mp4
# Installs into /workspace/LatentSync + /workspace/venv_ls the first time (≈5 min + ≈5 GB of checkpoints),
# then regenerates only the mouth so it follows `voice` exactly (output audio = voice, starting at 0).
# Recipe proven on 4-dic-2026 (lab/gpu/run.sh): mediapipe 0.10.15, python 3.10, cu121 wheels.
set -euo pipefail
IN=$(realpath "$1"); VOICE=$(realpath "$2"); OUTV=$(realpath -m "$3")
W=/workspace
export UV_CACHE_DIR=$W/.uvcache HF_HUB_ENABLE_HF_TRANSFER=0 HF_HUB_DISABLE_XET=1 HF_HUB_DOWNLOAD_TIMEOUT=60 UV_HTTP_TIMEOUT=300
command -v uv >/dev/null || pip install -q uv
cd $W; [ -d LatentSync ] || git clone -q --depth 1 https://github.com/bytedance/LatentSync
cd LatentSync
sed -i 's/^mediapipe==.*/mediapipe==0.10.15/' requirements.txt
if [ ! -x $W/venv_ls/bin/python ] || ! $W/venv_ls/bin/python -c "import torch, omegaconf, mediapipe" 2>/dev/null; then
  rm -rf $W/venv_ls; uv venv -q --python 3.10 $W/venv_ls
  uv pip install -q --no-config --python $W/venv_ls/bin/python --index-url https://pypi.org/simple \
    --extra-index-url https://download.pytorch.org/whl/cu121 --index-strategy unsafe-best-match \
    -r requirements.txt huggingface_hub 2>&1 | tail -3
  uv cache clean -q 2>/dev/null || true
fi
for i in 1 2 3 4; do
  rm -f checkpoints/.cache/huggingface/download/*.lock 2>/dev/null || true
  timeout 900 $W/venv_ls/bin/python - <<'PY' && break
from huggingface_hub import snapshot_download
snapshot_download("ByteDance/LatentSync-1.6", local_dir="checkpoints",
                  allow_patterns=["whisper/tiny.pt", "latentsync_unet.pt", "auxiliary/syncnet_v2.model", "auxiliary/sfd_face.pth"])
print("latentsync checkpoints OK")
PY
  echo "latentsync download attempt $i failed; retrying"
done
# LatentSync wants 25 fps input
ffmpeg -v error -y -i "$IN" -an -r 25 -c:v libx264 -crf 14 -preset veryfast /tmp/ls_in25.mp4
$W/venv_ls/bin/python -m scripts.inference --unet_config_path configs/unet/stage2_512.yaml \
  --inference_ckpt_path checkpoints/latentsync_unet.pt --inference_steps 20 --guidance_scale 1.5 \
  --enable_deepcache --seed 1247 --video_path /tmp/ls_in25.mp4 --audio_path "$VOICE" --video_out_path "$OUTV"
[ -s "$OUTV" ] && echo "LIPSYNC OK $OUTV"
