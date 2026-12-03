#!/usr/bin/env bash
# AxiomAI — GPU benchmark (lab only). Runs INSIDE a rented pod (RunPod "PyTorch" template, A100 80 GB, ≥200 GB disk).
#   unzip gpu_kit.zip && bash gpu_kit/run.sh
# What it does (nothing is uploaded anywhere; results stay in the pod until you download them):
#   A) LatentSync 1.6 (512 px lip sync) over Axira's long body + her voice   → compares with our MuseTalk V5
#   B) Wan2.2-S2V-14B (voice + one image → video with head/shoulders/hands motion), 5 s first, then the full voice
#   C) SyncNet confidence for every output (same evaluator as tools/avatar-qa/syncnet_conf.py)
# Hard stop: the whole run is killed after MAX_HOURS (default 4 h ≈ $6–7 on an A100 PCIe at $1.39–1.79/h).
# At the end: resultados_gpu.zip (videos, logs, timings, versions). Then STOP/TERMINATE the pod in RunPod.
set -uo pipefail
MAX_HOURS=${MAX_HOURS:-4}
KIT=$(cd "$(dirname "$0")" && pwd); WORK=${WORK:-/workspace/axiomai}; OUT=$WORK/resultados
mkdir -p "$WORK" "$OUT"; exec > >(tee -a "$OUT/run.log") 2>&1
START=$(date +%s)
( sleep $((MAX_HOURS*3600)); echo "TOPE DE TIEMPO ($MAX_HOURS h) — detengo todo"; pkill -f generate.py; pkill -f scripts.inference; kill 0 ) &
WATCH=$!
t(){ echo "$(( $(date +%s) - START )) s"; }
step(){ echo; echo "=== $* ($(t)) ==="; }
step "máquina"; nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv; python3 --version; df -h "$WORK" | tail -1
export HF_HUB_ENABLE_HF_TRANSFER=0 HF_HUB_DISABLE_XET=1
pip install -q "huggingface_hub[cli]" 2>&1 | tail -1
IN=$KIT/inputs; ls -la "$IN"
declare -A SECS

# ---------- A) LatentSync 1.6 ----------
step "A) LatentSync 1.6"
cd "$WORK"; [ -d LatentSync ] || git clone -q --depth 1 https://github.com/bytedance/LatentSync
cd LatentSync && git rev-parse HEAD > "$OUT/latentsync_commit.txt"
python3 -m venv /workspace/venv_ls && source /workspace/venv_ls/bin/activate
pip install -q -r requirements.txt 2>&1 | tail -2
huggingface-cli download ByteDance/LatentSync-1.6 whisper/tiny.pt latentsync_unet.pt auxiliary/syncnet_v2.model auxiliary/sfd_face.pth --local-dir checkpoints >/dev/null
S=$(date +%s)
python -m scripts.inference --unet_config_path configs/unet/stage2_512.yaml --inference_ckpt_path checkpoints/latentsync_unet.pt \
  --inference_steps 20 --guidance_scale 1.5 --enable_deepcache --seed 1247 \
  --video_path "$IN/axira_cuerpo_largo.mp4" --audio_path "$IN/axira_voz.wav" --video_out_path "$OUT/A_latentsync_axira.mp4" || echo "A FALLÓ"
SECS[A]=$(( $(date +%s) - S ))
for v in "$OUT/A_latentsync_axira.mp4" "$IN/referencia_musetalk_v5.mp4"; do
  [ -f "$v" ] && python -m eval.eval_sync_conf --video_path "$v" 2>&1 | tail -2 | tee -a "$OUT/syncnet.txt"
done
pip freeze > "$OUT/A_pip_freeze.txt"; deactivate

# ---------- B) Wan2.2-S2V-14B ----------
step "B) Wan2.2-S2V-14B"
cd "$WORK"; [ -d Wan2.2 ] || git clone -q --depth 1 https://github.com/Wan-Video/Wan2.2
cd Wan2.2 && git rev-parse HEAD > "$OUT/wan_commit.txt"
python3 -m venv /workspace/venv_wan && source /workspace/venv_wan/bin/activate
pip install -q "torch>=2.4.0" torchvision torchaudio 2>&1 | tail -1
grep -v flash_attn requirements.txt > /tmp/req_wan.txt; pip install -q -r /tmp/req_wan.txt 2>&1 | tail -1
pip install -q flash_attn --no-build-isolation 2>&1 | tail -1 || echo "flash_attn no instaló (sigue sin él)"
pip install -q -r requirements_s2v.txt 2>&1 | tail -1 || true
huggingface-cli download Wan-AI/Wan2.2-S2V-14B --local-dir ./Wan2.2-S2V-14B >/dev/null
PROMPT="A friendly Latina customer-service assistant in a navy blouse talks to the camera in a bright modern office, natural head motion, relaxed shoulders, small open-hand gestures, steady camera."
ffmpeg -v error -y -i "$IN/axira_voz.wav" -t 5 "$IN/axira_voz_5s.wav"
for case in 5s full; do
  AUD="$IN/axira_voz.wav"; [ $case = 5s ] && AUD="$IN/axira_voz_5s.wav"
  S=$(date +%s)
  python generate.py --task s2v-14B --size 720*1280 --ckpt_dir ./Wan2.2-S2V-14B/ --offload_model True --convert_model_dtype \
    --prompt "$PROMPT" --image "$IN/axira_frente.jpg" --audio "$AUD" --base_seed 1247 --infer_frames 80 \
    --save_file "$OUT/B_wan_s2v_axira_$case.mp4" || echo "B $case FALLÓ"
  SECS[B_$case]=$(( $(date +%s) - S ))
  # S2V writes video only in some versions: put the original voice back without changing its timing
  if [ -f "$OUT/B_wan_s2v_axira_$case.mp4" ]; then
    ffmpeg -v error -y -i "$OUT/B_wan_s2v_axira_$case.mp4" -i "$AUD" -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac "$OUT/B_wan_s2v_axira_${case}_voz.mp4"
  fi
done
nvidia-smi --query-gpu=memory.used --format=csv >> "$OUT/memoria.txt"
pip freeze > "$OUT/B_pip_freeze.txt"; deactivate

# ---------- C) SyncNet for B ----------
step "C) SyncNet"
source /workspace/venv_ls/bin/activate; cd "$WORK/LatentSync"
for v in "$OUT"/B_wan_s2v_axira_*_voz.mp4; do [ -f "$v" ] && python -m eval.eval_sync_conf --video_path "$v" 2>&1 | tail -2 | tee -a "$OUT/syncnet.txt"; done
deactivate

step "fin"
{ echo "{"; for k in "${!SECS[@]}"; do echo "  \"$k\": ${SECS[$k]},"; done; echo "  \"total\": $(( $(date +%s) - START ))"; echo "}"; } > "$OUT/tiempos_s.json"
cd "$WORK" && zip -qr resultados_gpu.zip resultados && ls -la resultados_gpu.zip
kill $WATCH 2>/dev/null
echo "LISTO. Descarga $WORK/resultados_gpu.zip, súbelo al chat y APAGA/BORRA el pod en RunPod."
