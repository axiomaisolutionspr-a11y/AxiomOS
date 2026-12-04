#!/usr/bin/env bash
# AxiomAI — rerun of step A (LatentSync 1.6) + SyncNet for all outputs, after Wan finished.
set -uo pipefail
WORK=/workspace/axiomai; OUT=$WORK/resultados; IN=/workspace/gpu_kit/inputs
exec > >(tee -a "$OUT/runA.log") 2>&1
export UV_CACHE_DIR=/workspace/.uvcache HF_HUB_DISABLE_XET=1 UV_HTTP_TIMEOUT=300
echo "=== A2) LatentSync $(date)"; df -h /workspace | tail -1
cd "$WORK/LatentSync"
sed -i 's/^mediapipe==.*/mediapipe==0.10.15/' requirements.txt
rm -rf /workspace/venv_ls; uv venv -q --python 3.10 /workspace/venv_ls && source /workspace/venv_ls/bin/activate
uv pip install --no-config --index-url https://pypi.org/simple --extra-index-url https://download.pytorch.org/whl/cu121 --index-strategy unsafe-best-match -r requirements.txt huggingface_hub 2>&1 | tail -4
uv cache clean -q 2>/dev/null
python -c "import torch,omegaconf,mediapipe;print('torch',torch.__version__,'cuda',torch.cuda.is_available())"
python - <<'PY'
from huggingface_hub import snapshot_download
snapshot_download("ByteDance/LatentSync-1.6", local_dir="checkpoints", allow_patterns=["whisper/tiny.pt","latentsync_unet.pt","auxiliary/syncnet_v2.model","auxiliary/sfd_face.pth"])
print("descargado")
PY
S=$(date +%s)
python -m scripts.inference --unet_config_path configs/unet/stage2_512.yaml --inference_ckpt_path checkpoints/latentsync_unet.pt \
  --inference_steps 20 --guidance_scale 1.5 --enable_deepcache --seed 1247 \
  --video_path "$IN/axira_cuerpo_largo.mp4" --audio_path "$IN/axira_voz.wav" --video_out_path "$OUT/A_latentsync_axira.mp4" || echo "A FALLÓ"
echo "A segundos: $(( $(date +%s) - S ))" | tee "$OUT/tiempo_A.txt"
for v in "$OUT/A_latentsync_axira.mp4" "$IN/referencia_musetalk_v5.mp4" "$OUT"/B_wan_s2v_axira_*_voz.mp4; do
  [ -f "$v" ] && { echo "SyncNet $v"; python -m eval.eval_sync_conf --video_path "$v" 2>&1 | tail -2; } | tee -a "$OUT/syncnet.txt"
done
uv pip freeze > "$OUT/A_pip_freeze.txt"; deactivate
cd "$WORK" && rm -f resultados_gpu.zip && zip -qr resultados_gpu.zip resultados && ls -la resultados_gpu.zip
echo "LISTO A2"
