#!/usr/bin/env bash
# AxiomAI Video Studio — GPU box bootstrap for the LongCat-Video-Avatar 1.6 A/B test (Vast.ai, image vastai/pytorch,
# A100/H100 80 GB, disk ≥ 150 GB). Goes into the job folder as bootstrap.sh; the Vast template's On-start line
# (render/README.md) waits for /workspace/job/bootstrap.sh and runs it — same flow as the Wan2.2 bootstrap.
#
# Unattended:
#   1. installs LongCat-Video (pinned commit, Python 3.10 venv, torch 2.6 cu124 as upstream pins; flash-attn 2 wheel
#      when available, otherwise PyTorch SDPA — same math, a bit slower) and fails fast if the GPU is unusable;
#   2. downloads only the weights the avatar demo loads (~79 GB, incl. the INT8 DiT used if bf16 runs out of memory) with bounded retries;
#   3. runs longcat_job.py (one render per variant in job.json) → /workspace/out/<job_id>/<variant>/final.mp4 + QA;
#   4. backs /workspace/out/ up to Drive by itself, then destroys the instance (KEEP_AFTER_DONE_MIN, default 20;
#      150 if the backup could not be requested) or at MAX_MIN (default 200) whatever happens.
set -uo pipefail
JOB=/workspace/job; OUT=/workspace/out; LC=/workspace/axiomai/LongCat-Video
LC_COMMIT=${LC_COMMIT:-58eb336edc5c8c63389838727e40b8c18434e54e}   # main of 15-nov-2026 (Avatar 1.6 release)
MAX_MIN=${MAX_MIN:-200}; KEEP_AFTER_DONE_MIN=${KEEP_AFTER_DONE_MIN:-20}
mkdir -p "$OUT"; exec > >(tee -a "$OUT/bootstrap.log") 2>&1
START=$(date +%s); t(){ echo "$(( $(date +%s) - START )) s"; }; step(){ echo; echo "=== $* ($(t)) ==="; }
destroy_self(){ echo "destroying instance ${CONTAINER_ID:-?}: $1"
  pip install -q vastai >/dev/null 2>&1; vastai destroy instance "$CONTAINER_ID" --api-key "$CONTAINER_API_KEY" -y \
  || vastai destroy instance "$CONTAINER_ID" --api-key "$CONTAINER_API_KEY"; }
( sleep $(( MAX_MIN * 60 )); echo "MAX_MIN reached"; destroy_self "max lifetime ${MAX_MIN} min" ) &
until [ -f "$JOB/job.json" ]; do sleep 10; done
JOB_ID=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["job_id"])' "$JOB/job.json" 2>/dev/null || echo unknown)
DRIVE_DST="${DRIVE_OUT_ROOT:-/axiomai-render/out}/$JOB_ID/"
pip install -q vastai >/dev/null 2>&1
backup(){ for i in 1 2 3; do
    if vastai cloud copy --src /workspace/out/ --dst "$DRIVE_DST" --instance "$CONTAINER_ID" \
         --connection "${DRIVE_CONNECTION_ID:-47865}" --transfer "Instance To Cloud" --api-key "$CONTAINER_API_KEY"; then
      echo "respaldo pedido a Drive: $DRIVE_DST"; return 0; fi
    echo "respaldo intento $i falló"; sleep 60
  done; return 1; }
fail(){ echo "FALLÓ: $1"; echo FAILED > "$OUT/STATUS"; backup; sleep 180; destroy_self "$1"; exit 1; }

step "máquina"; nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader; df -h /workspace | tail -1
command -v uv >/dev/null || pip install -q uv
export UV_CACHE_DIR=/workspace/.uvcache HF_HUB_DISABLE_XET=1 UV_HTTP_TIMEOUT=300 HF_HUB_DOWNLOAD_TIMEOUT=60 HF_HUB_ENABLE_HF_TRANSFER=0

step "instalar LongCat-Video"
mkdir -p /workspace/axiomai && cd /workspace/axiomai
[ -d LongCat-Video ] || git clone -q https://github.com/meituan-longcat/LongCat-Video
cd "$LC" && git checkout -q "$LC_COMMIT" 2>/dev/null; git rev-parse HEAD > "$OUT/longcat_commit.txt"
[ -d /workspace/venv_lc ] || uv venv -q --python 3.10 /workspace/venv_lc
source /workspace/venv_lc/bin/activate
if ! python -c "import torch, diffusers, librosa, audio_separator" 2>/dev/null; then
  uv pip install -q --no-config --index-url https://download.pytorch.org/whl/cu124 torch==2.6.0 torchvision==0.21.0 torchaudio==2.6.0 2>&1 | tail -3
  { cat requirements.txt; echo; cat requirements_avatar.txt; } | grep -v -i -E '^(torch|torchvision|torchaudio|flash.attn|flash_attn|streamlit|tritonserverclient|libsndfile1)([=<> ]|$)' \
    | grep -v '^\s*#' | grep -v '^\s*$' > /tmp/req_lc.txt
  echo 'torch==2.6.0' > /tmp/pin_torch.txt   # keep the CUDA 12.4 build installed above (PyPI's 2.6.0 is also cu124)
  uv pip install -q --no-config --index-url https://pypi.org/simple -r /tmp/req_lc.txt -c /tmp/pin_torch.txt huggingface_hub ninja packaging pillow setuptools wheel 2>&1 | tail -5 \
    || { echo "versiones exactas fallaron; instalo sin fijar versión"; sed 's/[=<>].*//' /tmp/req_lc.txt > /tmp/req_lc_loose.txt
         uv pip install -q --no-config --index-url https://pypi.org/simple -r /tmp/req_lc_loose.txt -c /tmp/pin_torch.txt huggingface_hub setuptools wheel 2>&1 | tail -5; }
  # flash-attn 2.7.4.post1 prebuilt wheel for torch 2.6 / CUDA 12 / Python 3.10 (no compile on the box)
  uv pip install -q --no-config "https://github.com/Dao-AILab/flash-attention/releases/download/v2.7.4.post1/flash_attn-2.7.4.post1+cu12torch2.6cxx11abiFALSE-cp310-cp310-linux_x86_64.whl" 2>&1 | tail -2 || true
  uv cache clean -q 2>/dev/null
fi
python -c "import torch; print('TORCH', torch.__version__, torch.version.cuda, torch.cuda.is_available())"
python -c "import torch,sys; torch.zeros(1).cuda(); sys.exit(0)" 2>/dev/null \
  || fail "GPU no usable con torch 2.6 cu124 (driver $(nvidia-smi --query-gpu=driver_version --format=csv,noheader))"
# attention backend: flash-attn 2 if the wheel imports; otherwise xformers (upstream supports it in every attention
# path, including the varlen cross-attention), switched on in the model configs after the download
if python -c "import flash_attn" 2>/dev/null; then ATTN=fa2; else ATTN=xformers
  uv pip install -q --no-config --index-url https://download.pytorch.org/whl/cu124 xformers==0.0.29.post3 2>&1 | tail -2
  python -c "import xformers.ops" 2>/dev/null || fail "ni flash-attn ni xformers importan con torch 2.6"
fi
echo "atención: $ATTN"
# smoke test BEFORE the ~80 GB download (5-dic-2026: a uv venv has no setuptools, triton imports it when the DiT
# starts, and all three LongCat variants died 8 s into the render after 15 min of downloads)
python -c "import setuptools" 2>/dev/null || uv pip install -q --no-config setuptools wheel
ATTN=$ATTN python - <<'PY' || fail "LongCat no importa (ver arriba)"
import torch, setuptools, triton
from triton.runtime.build import _build  # what failed on 5-dic
# exactly the imports of run_demo_avatar_single_audio_to_video.py (LongCat commit 58eb336)
from transformers import AutoTokenizer, UMT5EncoderModel
from diffusers.utils import load_image
from longcat_video.pipeline_longcat_video_avatar import LongCatVideoAvatarPipeline
from longcat_video.modules.scheduling_flow_match_euler_discrete import FlowMatchEulerDiscreteScheduler
from longcat_video.modules.autoencoder_kl_wan import AutoencoderKLWan
from longcat_video.modules.avatar.longcat_video_dit_avatar import LongCatVideoAvatarTransformer3DModel
from longcat_video.modules.quantization import enable_fp8_ffn, load_quantized_dit
from longcat_video.context_parallel import context_parallel_util
from longcat_video.audio_process import get_audio_encoder, get_audio_feature_extractor
from longcat_video.audio_process.torch_utils import save_video_ffmpeg
from longcat_video.audio_process.vocal_separator import separate_vocals
from audio_separator.separator import Separator
import importlib; importlib.import_module('flash_attn' if __import__('os').environ.get('ATTN','fa2')=='fa2' else 'xformers.ops')
x = torch.randn(1, 4, 64, 64, device="cuda", dtype=torch.bfloat16)
print("SMOKE OK", torch.__version__, triton.__version__, float(torch.nn.functional.scaled_dot_product_attention(x, x, x).abs().mean()))
PY

step "venv de QA (mediapipe, Silero, gráficas)"
( [ -d /workspace/venv_qa ] || uv venv -q --python 3.10 /workspace/venv_qa ) && \
  /workspace/venv_qa/bin/python -c "import mediapipe, cv2, silero_vad, soundfile, matplotlib" 2>/dev/null || \
  uv pip install -q --no-config --python /workspace/venv_qa/bin/python --index-url https://pypi.org/simple \
    --extra-index-url https://download.pytorch.org/whl/cpu --index-strategy unsafe-best-match \
    mediapipe==0.10.21 opencv-python-headless numpy torch silero-vad soundfile matplotlib 2>&1 | tail -2 || true
[ -x /workspace/venv_qa/bin/python ] && export AV_PYTHON=/workspace/venv_qa/bin/python

step "bajar pesos (solo lo que usa el avatar)"
dl(){ local repo=$1 dir=$2 pats=$3 ok=0
  for i in 1 2 3 4 5 6; do
    rm -f "$dir"/.cache/huggingface/download/*.lock "$dir"/.cache/huggingface/download/*/*.lock 2>/dev/null
    if timeout 1500 python -c "import sys,json; from huggingface_hub import snapshot_download as s; s(sys.argv[1], local_dir=sys.argv[2], allow_patterns=json.loads(sys.argv[3]))" "$repo" "$dir" "$pats"; then ok=1; break; fi
    echo "descarga $repo intento $i falló o se trabó; reintento"
  done; [ $ok = 1 ]; }
mkdir -p weights
dl meituan-longcat/LongCat-Video weights/LongCat-Video \
  '["*.json","tokenizer/*","text_encoder/*","vae/*","scheduler/*"]' || fail "no pude bajar LongCat-Video (base)"
dl meituan-longcat/LongCat-Video-Avatar-1.6 weights/LongCat-Video-Avatar-1.6 \
  '["*.json","scheduler/*","base_model/*","base_model_int8/*","loraA/*","loraB/*","vocal_separator/*","whisper-large-v3/*.json","whisper-large-v3/*.txt","whisper-large-v3/model.safetensors"]' \
  || fail "no pude bajar LongCat-Video-Avatar-1.6"
# planos de ambiente (b-roll, render/worker/broll_job.py) need the base video model too: dit + its LoRAs
HAS_BROLL=$(python3 -c 'import json,sys;print(1 if json.load(open(sys.argv[1])).get("broll") else 0)' "$JOB/job.json")
[ "$HAS_BROLL" = 1 ] && { dl meituan-longcat/LongCat-Video weights/LongCat-Video '["dit/*","lora/*"]' || echo "sin modelo base: no habrá b-roll"; }
[ "$ATTN" = xformers ] && python - <<'PY'
import json, glob
for p in glob.glob("weights/*/*/config.json"):
    c = json.load(open(p))
    if "enable_flashattn2" in c or "enable_flashattn3" in c:
        c.update(enable_flashattn3=False, enable_flashattn2=False, enable_xformers=True); json.dump(c, open(p, "w"), indent=1)
        print("xformers en", p)
PY
du -sh weights/* | tee -a "$OUT/weights_size.txt"

step "render (variantes A/B)"
sleep 20
export LONGCAT_DIR="$LC" RENDER_OUT="$OUT" PYTHONPATH="$JOB:${PYTHONPATH:-}"
if [ "$HAS_BROLL" = 1 ] && [ -f "$JOB/broll_job.py" ]; then
  step "planos de ambiente (b-roll)"
  torchrun --nproc_per_node=1 "$JOB/broll_job.py" "$JOB" > "$OUT/broll.log" 2>&1 || echo "b-roll con errores (ver broll.log)"
  torch_gc_sleep=10; sleep $torch_gc_sleep
fi
if [ -z "$(python3 -c 'import json,sys;print(1 if json.load(open(sys.argv[1])).get("variants") else "")' "$JOB/job.json")" ]; then echo DONE > "$OUT/STATUS"
elif python "$JOB/longcat_job.py" "$JOB"; then echo DONE > "$OUT/STATUS"; else echo FAILED > "$OUT/STATUS"; fi
cat "$OUT/STATUS"; uv pip freeze > "$OUT/pip_freeze.txt" 2>/dev/null
deactivate 2>/dev/null || true
# variant D (optional): the previous Wan2.2 render with the whole picture shifted into time with the voice
# (it ran 240 ms early), then LatentSync on the mouth — the cheap fix for the old pipeline, for the A/B
if [ -f "$JOB/pr002_alineado.mp4" ] && python3 -c 'import json,sys;sys.exit(0 if json.load(open(sys.argv[1])).get("variant_d", True) else 1)' "$JOB/job.json"; then
  step "variante D: pr-002 alineado + LatentSync"
  D="$OUT/$JOB_ID/D_pr002_alineado_latentsync"; mkdir -p "$D"
  if timeout 2400 bash "$JOB/lipsync.sh" "$JOB/pr002_alineado.mp4" "$JOB/voz.wav" "$D/lipsync.mp4" > "$D/run.log" 2>&1; then
    /workspace/venv_lc/bin/python "$JOB/post.py" "$D/lipsync.mp4" "$JOB/voz_hq.wav" "$D/final.mp4" --offset 0 && \
    FACE_LANDMARKER="$JOB/face_landmarker.task" ${AV_PYTHON:-python3} "$JOB/audit.py" "$D/final.mp4" --audio "$JOB/voz_hq.wav" --out "$D/qa" > "$D/qa.log" 2>&1
    echo "variante D: ok"
  else echo "variante D: falló (ver $D/run.log)"; tail -5 "$D/run.log"; fi
fi
step "fin — respaldar /workspace/out a Drive"
backed=0; backup && backed=1
[ $backed = 1 ] || KEEP_AFTER_DONE_MIN=${KEEP_IF_NOT_BACKED_MIN:-150}
step "me destruyo en ${KEEP_AFTER_DONE_MIN} min (respaldo automático: $backed)"
sleep $(( KEEP_AFTER_DONE_MIN * 60 )); destroy_self "job finished ${KEEP_AFTER_DONE_MIN} min ago"
