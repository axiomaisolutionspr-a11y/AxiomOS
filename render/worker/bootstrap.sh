#!/usr/bin/env bash
# AxiomAI Video Studio — GPU box bootstrap (Vast.ai, image vastai/pytorch, A100/H100 80 GB, disk ≥ 110 GB).
#
# How it starts: the Vast template's On-start script is the one line in render/README.md. It waits until the
# job folder (this script + run_job.py + post.py + logo + job.json + image + voice) has been restored from
# Google Drive into /workspace/job/ with Vast "Cloud sync → Restore from Cloud", then runs this script.
#
# What it does, unattended:
#   1. installs Wan2.2-S2V (Python 3.10 venv, SDPA instead of flash-attn) and downloads the 14B model with
#      bounded retries (the HF CDN hung for 20+ min on 4-dic-2026);
#   2. renders the job with run_job.py → /workspace/out/<job_id>/final.mp4 + result.json + logs;
#   3. writes /workspace/out/STATUS (DONE or FAILED) and backs /workspace/out/ up to Drive by itself
#      (vastai cloud copy, connection DRIVE_CONNECTION_ID, default 47865 = "axiomai-drive");
#   4. cost guards: destroys its own instance KEEP_AFTER_DONE_MIN after finishing (default 45) or after
#      MAX_MIN total minutes (default 270 = 4.5 h), using the per-instance CONTAINER_API_KEY Vast injects.
set -uo pipefail
JOB=/workspace/job; OUT=/workspace/out; WAN=/workspace/axiomai/Wan2.2
MAX_MIN=${MAX_MIN:-270}; KEEP_AFTER_DONE_MIN=${KEEP_AFTER_DONE_MIN:-45}
mkdir -p "$OUT"; exec > >(tee -a "$OUT/bootstrap.log") 2>&1
START=$(date +%s); t(){ echo "$(( $(date +%s) - START )) s"; }; step(){ echo; echo "=== $* ($(t)) ==="; }
destroy_self(){ echo "destroying instance ${CONTAINER_ID:-?}: $1"
  pip install -q vastai >/dev/null 2>&1; vastai destroy instance "$CONTAINER_ID" --api-key "$CONTAINER_API_KEY" -y \
  || vastai destroy instance "$CONTAINER_ID" --api-key "$CONTAINER_API_KEY"; }
( sleep $(( MAX_MIN * 60 )); echo "MAX_MIN reached"; destroy_self "max lifetime ${MAX_MIN} min" ) &

step "máquina"; nvidia-smi --query-gpu=name,memory.total --format=csv,noheader; df -h /workspace | tail -1
command -v uv >/dev/null || pip install -q uv
export UV_CACHE_DIR=/workspace/.uvcache HF_HUB_DISABLE_XET=1 UV_HTTP_TIMEOUT=300 HF_HUB_DOWNLOAD_TIMEOUT=60

step "instalar Wan2.2"
mkdir -p /workspace/axiomai && cd /workspace/axiomai
[ -d Wan2.2 ] || git clone -q --depth 1 https://github.com/Wan-Video/Wan2.2
cd "$WAN" && git rev-parse HEAD > "$OUT/wan_commit.txt"
grep -q AXIOM_SDPA wan/modules/attention.py || cat >> wan/modules/attention.py <<'PY'

# AXIOM_SDPA: fallback when flash-attn is not installed
if not (FLASH_ATTN_2_AVAILABLE or FLASH_ATTN_3_AVAILABLE):
    _axiom_attention = attention
    def flash_attention(q, k, v, q_lens=None, k_lens=None, dropout_p=0., softmax_scale=None, q_scale=None,
                        causal=False, window_size=(-1, -1), deterministic=False, dtype=torch.bfloat16, version=None):
        return _axiom_attention(q, k, v, q_lens=q_lens, k_lens=k_lens, dropout_p=dropout_p, softmax_scale=softmax_scale,
                                q_scale=q_scale, causal=causal, window_size=window_size, deterministic=deterministic, dtype=dtype)
PY
[ -d /workspace/venv_wan ] || uv venv -q --python 3.10 /workspace/venv_wan
source /workspace/venv_wan/bin/activate
if ! python -c "import torch, wan, peft, PIL" 2>/dev/null; then
  grep -v -i flash_attn requirements.txt > /tmp/req_wan.txt
  [ -f requirements_s2v.txt ] && grep -v -i flash_attn requirements_s2v.txt >> /tmp/req_wan.txt
  # torch ONLY from the CUDA 12.8 index: PyPI's newest torch is built for CUDA 13 and fails on hosts whose driver
  # tops out at 12.x (5-dic-2026, France A100, driver 12.8). cu128 wheels run on 12.8+ and 13.x drivers alike.
  uv pip install -q --no-config --index-url https://download.pytorch.org/whl/cu128 torch torchvision torchaudio 2>&1 | tail -3
  uv pip install -q --no-config --index-url https://pypi.org/simple -r /tmp/req_wan.txt huggingface_hub peft pillow 2>&1 | tail -3
  uv cache clean -q 2>/dev/null
fi
python -c "import torch, wan; print('WAN OK', torch.__version__, torch.version.cuda, torch.cuda.is_available())" 2>&1 | tail -1
# fail fast (and back up the log) instead of paying for a box that cannot use its GPU
if ! python -c "import torch,sys; torch.zeros(1).cuda(); sys.exit(0)" 2>/dev/null; then
  echo "GPU NO USABLE con este torch (driver: $(nvidia-smi --query-gpu=driver_version --format=csv,noheader))"
  echo FAILED > "$OUT/STATUS"
  until [ -f "$JOB/job.json" ]; do sleep 10; done
  JID=$(python -c 'import json,sys;print(json.load(open(sys.argv[1]))["job_id"])' "$JOB/job.json" 2>/dev/null || echo unknown)
  pip install -q vastai >/dev/null 2>&1
  vastai cloud copy --src /workspace/out/ --dst "${DRIVE_OUT_ROOT:-/axiomai-render/out}/$JID/" --instance "$CONTAINER_ID" \
    --connection "${DRIVE_CONNECTION_ID:-47865}" --transfer "Instance To Cloud" --api-key "$CONTAINER_API_KEY"
  sleep 180; destroy_self "GPU unusable with installed torch"; exit 1
fi
# small separate venv for the lip-offset measurement and the QA audit (mediapipe, Silero VAD, plots); optional —
# post.py falls back to −0.24 s and run_job.py reports "qa: error" if it is missing. CPU torch keeps it small.
( [ -d /workspace/venv_qa ] || uv venv -q --python 3.10 /workspace/venv_qa ) && \
  /workspace/venv_qa/bin/python -c "import mediapipe, cv2, silero_vad, soundfile, matplotlib" 2>/dev/null || \
  uv pip install -q --no-config --python /workspace/venv_qa/bin/python --index-url https://pypi.org/simple \
    --extra-index-url https://download.pytorch.org/whl/cpu --index-strategy unsafe-best-match \
    mediapipe==0.10.21 opencv-python-headless numpy torch silero-vad soundfile matplotlib 2>&1 | tail -2 || true
[ -x /workspace/venv_qa/bin/python ] && export AV_PYTHON=/workspace/venv_qa/bin/python

step "bajar modelo"
ok=0
for i in 1 2 3 4 5 6; do
  rm -f ./Wan2.2-S2V-14B/.cache/huggingface/download/*.lock
  if timeout 900 python -c 'from huggingface_hub import snapshot_download as s; s("Wan-AI/Wan2.2-S2V-14B", local_dir="./Wan2.2-S2V-14B")'; then ok=1; break; fi
  echo "descarga intento $i se trabó o falló; reintento"
done
[ $ok = 1 ] || { echo FAILED > "$OUT/STATUS"; echo "no pude bajar el modelo"; exit 1; }

step "esperar trabajo"
until [ -f "$JOB/job.json" ]; do sleep 10; done
sleep 20   # let Cloud sync finish copying the media files
step "render"
export WAN_DIR="$WAN" WAN_CKPT="$WAN/Wan2.2-S2V-14B" RENDER_OUT="$OUT"
if python "$JOB/run_job.py" "$JOB"; then echo DONE > "$OUT/STATUS"; else echo FAILED > "$OUT/STATUS"; fi
cat "$OUT/STATUS"; uv pip freeze > "$OUT/pip_freeze.txt" 2>/dev/null
# The box backs itself up (lesson of 5-dic-2026: it destroyed itself 45 min after finishing while nobody had
# backed it up yet, and the finished video was lost). Uses the per-instance key Vast injects.
JOB_ID=$(python -c 'import json,sys;print(json.load(open(sys.argv[1]))["job_id"])' "$JOB/job.json" 2>/dev/null || echo unknown)
DRIVE_DST="${DRIVE_OUT_ROOT:-/axiomai-render/out}/$JOB_ID/"
pip install -q vastai >/dev/null 2>&1
backup(){ for i in 1 2 3; do
    if vastai cloud copy --src /workspace/out/ --dst "$DRIVE_DST" --instance "$CONTAINER_ID" \
         --connection "${DRIVE_CONNECTION_ID:-47865}" --transfer "Instance To Cloud" --api-key "$CONTAINER_API_KEY"; then
      echo "respaldo pedido a Drive: $DRIVE_DST"; return 0; fi
    echo "respaldo intento $i falló"; sleep 60
  done; return 1; }
step "fin — respaldar /workspace/out a Drive"
backed=0; backup && backed=1

# optional exploratory full-body scene (job.json "scene"), after the main video is safe in Drive
if python -c 'import json,sys;sys.exit(0 if json.load(open(sys.argv[1])).get("scene") else 1)' "$JOB/job.json" 2>/dev/null; then
  step "escena de cuerpo completo (Wan2.2-TI2V-5B)"
  cd "$WAN"; free_gb=$(df -BG --output=avail /workspace | tail -1 | tr -dc 0-9)
  [ "${free_gb:-0}" -lt 35 ] && { echo "libero espacio: borro el modelo S2V (${free_gb} GB libres)"; rm -rf ./Wan2.2-S2V-14B; }
  ok=0
  for i in 1 2 3 4; do
    rm -f ./Wan2.2-TI2V-5B/.cache/huggingface/download/*.lock
    if timeout 900 python -c 'from huggingface_hub import snapshot_download as s; s("Wan-AI/Wan2.2-TI2V-5B", local_dir="./Wan2.2-TI2V-5B")'; then ok=1; break; fi
    echo "descarga TI2V intento $i falló; reintento"
  done
  if [ $ok = 1 ] && timeout 3600 python "$JOB/scene.py" "$JOB"; then echo "escena: ok"; else echo "escena: falló (el video principal no se afecta)"; fi
  backup && backed=1
fi
# Without a confirmed backup request, wait longer so the operator can still rescue the files (MAX_MIN still caps it).
[ $backed = 1 ] || KEEP_AFTER_DONE_MIN=${KEEP_IF_NOT_BACKED_MIN:-150}
step "me destruyo en ${KEEP_AFTER_DONE_MIN} min (respaldo automático: $backed)"
sleep $(( KEEP_AFTER_DONE_MIN * 60 )); destroy_self "job finished ${KEEP_AFTER_DONE_MIN} min ago"
