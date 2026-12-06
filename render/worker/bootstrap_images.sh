#!/usr/bin/env bash
# AxiomAI Video Studio — GPU box bootstrap for character images (Qwen-Image-Edit-2511, Apache 2.0, ~58 GB of weights).
# Same flow as bootstrap_longcat.sh: the Vast template's On-start waits for /workspace/job/bootstrap.sh; this script
# installs diffusers, smoke-tests the GPU BEFORE downloading, runs image_job.py, backs /workspace/out/ up to Drive and
# destroys the instance (KEEP_AFTER_DONE_MIN after the backup, or at MAX_MIN whatever happens).
# Needs an 80 GB GPU (A100/H100; the bf16 model is ~58 GB) and ≥ 120 GB disk.
set -uo pipefail
JOB=/workspace/job; OUT=/workspace/out
MAX_MIN=${MAX_MIN:-120}; KEEP_AFTER_DONE_MIN=${KEEP_AFTER_DONE_MIN:-15}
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
export UV_CACHE_DIR=/workspace/.uvcache HF_HUB_DISABLE_XET=1 UV_HTTP_TIMEOUT=300 HF_HUB_DOWNLOAD_TIMEOUT=60 HF_HOME=/workspace/hf

step "instalar diffusers"
[ -d /workspace/venv_img ] || uv venv -q --python 3.11 /workspace/venv_img
source /workspace/venv_img/bin/activate
uv pip install -q --no-config --index-url https://download.pytorch.org/whl/cu124 torch==2.6.0 torchvision==0.21.0 2>&1 | tail -2
uv pip install -q --no-config --index-url https://pypi.org/simple "git+https://github.com/huggingface/diffusers" \
  transformers accelerate safetensors sentencepiece pillow huggingface_hub setuptools 2>&1 | tail -3
python - <<'PY' || fail "diffusers/GPU no importan"
import torch
from diffusers import QwenImageEditPlusPipeline
torch.zeros(1).cuda(); print("SMOKE OK", torch.__version__, torch.cuda.get_device_name(0))
PY

step "bajar Qwen-Image-Edit-2511"
for i in 1 2 3; do python -c "from huggingface_hub import snapshot_download as s; s('${QWEN_EDIT_MODEL:-Qwen/Qwen-Image-Edit-2511}')" && break; sleep 30; done \
  || fail "no pude bajar el modelo"
du -sh /workspace/hf > "$OUT/weights_size.txt" 2>/dev/null

step "generar imágenes"
export RENDER_OUT="$OUT"
if python "$JOB/image_job.py" "$JOB"; then echo DONE > "$OUT/STATUS"; else echo FAILED > "$OUT/STATUS"; fi

step "respaldo y cierre"
if backup; then sleep $(( KEEP_AFTER_DONE_MIN * 60 )); else sleep 9000; fi
destroy_self "trabajo terminado"
