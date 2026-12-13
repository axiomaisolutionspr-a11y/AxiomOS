#!/usr/bin/env bash
# AxiomAI — GPU benchmark v2 (lab only). Vast.ai PyTorch template, A100 80 GB.
# v2 fixes: Python 3.10 venvs via uv (mediapipe 0.10.11 has no wheel for 3.12+),
# downloads via huggingface_hub python API (huggingface-cli was renamed), no flash-attn build
# (Wan2.2 patched to fall back to torch SDPA), uv cache cleaned to save disk.
set -uo pipefail
MAX_HOURS=${MAX_HOURS:-4}
KIT=$(cd "$(dirname "$0")" && pwd); WORK=${WORK:-/workspace/axiomai}; OUT=$WORK/resultados
mkdir -p "$WORK" "$OUT"; exec > >(tee -a "$OUT/run.log") 2>&1
START=$(date +%s)
( sleep $((MAX_HOURS*3600)); echo "TOPE DE TIEMPO ($MAX_HOURS h) — detengo todo"; pkill -f generate.py; pkill -f scripts.inference; kill 0 ) &
WATCH=$!
t(){ echo "$(( $(date +%s) - START )) s"; }
step(){ echo; echo "=== $* ($(t)) ==="; }
step "máquina"; nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv; df -h /workspace | tail -1
command -v uv >/dev/null || pip install -q uv
export UV_CACHE_DIR=/workspace/.uvcache HF_HUB_ENABLE_HF_TRANSFER=0 HF_HUB_DISABLE_XET=1 UV_HTTP_TIMEOUT=300
IN=$KIT/inputs; ls -la "$IN"
declare -A SECS
hfdl(){ python - "$@" <<'PY'
import sys
from huggingface_hub import snapshot_download
repo, d = sys.argv[1], sys.argv[2]; pats = sys.argv[3:] or None
snapshot_download(repo, local_dir=d, allow_patterns=pats)
print("descargado", repo)
PY
}

# ---------- A) LatentSync 1.6 ----------
step "A) LatentSync 1.6"
cd "$WORK"; [ -d LatentSync ] || git clone -q --depth 1 https://github.com/bytedance/LatentSync
cd LatentSync && git rev-parse HEAD > "$OUT/latentsync_commit.txt"
# mediapipe <=0.10.14 is no longer on PyPI (seen 2026-12-03); 0.10.15 works with LatentSync 1.6
sed -i 's/^mediapipe==.*/mediapipe==0.10.15/' requirements.txt
rm -rf /workspace/venv_ls; uv venv -q --python 3.10 /workspace/venv_ls && source /workspace/venv_ls/bin/activate
uv pip install -q --no-config --index-url https://pypi.org/simple --extra-index-url https://download.pytorch.org/whl/cu121 --index-strategy unsafe-best-match -r requirements.txt huggingface_hub 2>&1 | tail -3
uv cache clean -q 2>/dev/null
python -c "import torch,omegaconf,mediapipe;print('torch',torch.__version__,'cuda',torch.cuda.is_available())"
hfdl ByteDance/LatentSync-1.6 checkpoints whisper/tiny.pt latentsync_unet.pt auxiliary/syncnet_v2.model auxiliary/sfd_face.pth
S=$(date +%s)
python -m scripts.inference --unet_config_path configs/unet/stage2_512.yaml --inference_ckpt_path checkpoints/latentsync_unet.pt \
  --inference_steps 20 --guidance_scale 1.5 --enable_deepcache --seed 1247 \
  --video_path "$IN/axira_cuerpo_largo.mp4" --audio_path "$IN/axira_voz.wav" --video_out_path "$OUT/A_latentsync_axira.mp4" || echo "A FALLÓ"
SECS[A]=$(( $(date +%s) - S ))
for v in "$OUT/A_latentsync_axira.mp4" "$IN/referencia_musetalk_v5.mp4"; do
  [ -f "$v" ] && { echo "SyncNet $v"; python -m eval.eval_sync_conf --video_path "$v" 2>&1 | tail -2; } | tee -a "$OUT/syncnet.txt"
done
uv pip freeze > "$OUT/A_pip_freeze.txt"; deactivate

# ---------- B) Wan2.2-S2V-14B ----------
step "B) Wan2.2-S2V-14B"
cd "$WORK"; [ -d Wan2.2 ] || git clone -q --depth 1 https://github.com/Wan-Video/Wan2.2
cd Wan2.2 && git rev-parse HEAD > "$OUT/wan_commit.txt"
# No flash-attn: make flash_attention() fall back to torch SDPA (batch 1, so the padding mask is irrelevant)
grep -q AXIOM_SDPA wan/modules/attention.py || cat >> wan/modules/attention.py <<'PY'

# AXIOM_SDPA: fallback when flash-attn is not installed
if not (FLASH_ATTN_2_AVAILABLE or FLASH_ATTN_3_AVAILABLE):
    _axiom_attention = attention
    def flash_attention(q, k, v, q_lens=None, k_lens=None, dropout_p=0., softmax_scale=None, q_scale=None,
                        causal=False, window_size=(-1, -1), deterministic=False, dtype=torch.bfloat16, version=None):
        return _axiom_attention(q, k, v, q_lens=q_lens, k_lens=k_lens, dropout_p=dropout_p, softmax_scale=softmax_scale,
                                q_scale=q_scale, causal=causal, window_size=window_size, deterministic=deterministic, dtype=dtype)
PY
rm -rf /workspace/venv_wan; uv venv -q --python 3.10 /workspace/venv_wan && source /workspace/venv_wan/bin/activate
grep -v -i flash_attn requirements.txt > /tmp/req_wan.txt
[ -f requirements_s2v.txt ] && grep -v -i flash_attn requirements_s2v.txt >> /tmp/req_wan.txt
uv pip install -q "torch>=2.4.0" torchvision torchaudio -r /tmp/req_wan.txt huggingface_hub 2>&1 | tail -3
uv cache clean -q 2>/dev/null
python -c "import torch;print('torch',torch.__version__,'cuda',torch.cuda.is_available())"
# a killed earlier download leaves stale locks that hang snapshot_download at 0% (seen 2026-12-03)
rm -rf ./Wan2.2-S2V-14B/.cache
timeout 3600 bash -c "$(declare -f hfdl); hfdl Wan-AI/Wan2.2-S2V-14B ./Wan2.2-S2V-14B" || { echo "descarga Wan falló o pasó de 1 h"; }
df -h /workspace | tail -1
PROMPT="A friendly Latina customer-service assistant in a navy blouse talks to the camera in a bright modern office, natural head motion, relaxed shoulders, small open-hand gestures, steady camera."
ffmpeg -v error -y -i "$IN/axira_voz.wav" -t 5 "$IN/axira_voz_5s.wav"
for case in 5s full; do
  AUD="$IN/axira_voz.wav"; [ $case = 5s ] && AUD="$IN/axira_voz_5s.wav"
  S=$(date +%s)
  python generate.py --task s2v-14B --size 720*1280 --ckpt_dir ./Wan2.2-S2V-14B/ --offload_model True --convert_model_dtype \
    --prompt "$PROMPT" --image "$IN/axira_frente.jpg" --audio "$AUD" --base_seed 1247 --infer_frames 80 \
    --save_file "$OUT/B_wan_s2v_axira_$case.mp4" || echo "B $case FALLÓ"
  SECS[B_$case]=$(( $(date +%s) - S ))
  if [ -f "$OUT/B_wan_s2v_axira_$case.mp4" ]; then
    ffmpeg -v error -y -i "$OUT/B_wan_s2v_axira_$case.mp4" -i "$AUD" -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac "$OUT/B_wan_s2v_axira_${case}_voz.mp4"
  else
    [ $case = 5s ] && { echo "5 s falló: no intento la voz completa"; break; }
  fi
done
nvidia-smi --query-gpu=memory.used --format=csv >> "$OUT/memoria.txt"
uv pip freeze > "$OUT/B_pip_freeze.txt"; deactivate

# ---------- C) SyncNet for B ----------
step "C) SyncNet"
source /workspace/venv_ls/bin/activate; cd "$WORK/LatentSync"
for v in "$OUT"/B_wan_s2v_axira_*_voz.mp4; do [ -f "$v" ] && { echo "SyncNet $v"; python -m eval.eval_sync_conf --video_path "$v" 2>&1 | tail -2; } | tee -a "$OUT/syncnet.txt"; done
deactivate

step "fin"
{ echo "{"; for k in "${!SECS[@]}"; do echo "  \"$k\": ${SECS[$k]},"; done; echo "  \"total\": $(( $(date +%s) - START ))"; echo "}"; } > "$OUT/tiempos_s.json"
cd "$WORK" && rm -f resultados_gpu.zip && zip -qr resultados_gpu.zip resultados && ls -la resultados_gpu.zip
kill $WATCH 2>/dev/null
echo "LISTO. Descarga $WORK/resultados_gpu.zip y súbelo al chat."
