#!/usr/bin/env bash
# AxiomAI — Wan2.2-S2V cost test (lab only). Two runs: A) 480p, 20 steps, full voice (16.6 s); B) 720p, 20 steps, 5 s.
# Measures seconds per step and per clip, so we know the cost per minute. Results: /workspace/axiomai/resultados_wan.zip
set -uo pipefail
WORK=/workspace/axiomai; OUT=$WORK/resultados_wan; IN=/workspace/gpu_kit/inputs
mkdir -p "$WORK" "$OUT"; exec > >(tee -a "$OUT/run.log") 2>&1
START=$(date +%s); t(){ echo "$(( $(date +%s) - START )) s"; }; step(){ echo; echo "=== $* ($(t)) ==="; }
( sleep 7200; echo "TOPE 2 h — detengo todo"; pkill -f generate.py; kill 0 ) & WATCH=$!
step "máquina"; nvidia-smi --query-gpu=name,memory.total,memory.used --format=csv; df -h /workspace | tail -1
command -v uv >/dev/null || pip install -q uv
export UV_CACHE_DIR=/workspace/.uvcache HF_HUB_DISABLE_XET=1 UV_HTTP_TIMEOUT=300 HF_HUB_DOWNLOAD_TIMEOUT=60
step "instalar Wan2.2"
cd "$WORK"; [ -d Wan2.2 ] || git clone -q --depth 1 https://github.com/Wan-Video/Wan2.2
cd Wan2.2 && git rev-parse HEAD > "$OUT/wan_commit.txt"
grep -q AXIOM_SDPA wan/modules/attention.py || cat >> wan/modules/attention.py <<'PY'

# AXIOM_SDPA: fallback when flash-attn is not installed
if not (FLASH_ATTN_2_AVAILABLE or FLASH_ATTN_3_AVAILABLE):
    _axiom_attention = attention
    def flash_attention(q, k, v, q_lens=None, k_lens=None, dropout_p=0., softmax_scale=None, q_scale=None,
                        causal=False, window_size=(-1, -1), deterministic=False, dtype=torch.bfloat16, version=None):
        return _axiom_attention(q, k, v, q_lens=q_lens, k_lens=k_lens, dropout_p=dropout_p, softmax_scale=softmax_scale,
                                q_scale=q_scale, causal=causal, window_size=window_size, deterministic=deterministic, dtype=dtype)
PY
uv venv -q --python 3.10 /workspace/venv_wan 2>/dev/null; source /workspace/venv_wan/bin/activate
grep -v -i flash_attn requirements.txt > /tmp/req_wan.txt
[ -f requirements_s2v.txt ] && grep -v -i flash_attn requirements_s2v.txt >> /tmp/req_wan.txt
uv pip install -q --no-config --index-url https://pypi.org/simple --extra-index-url https://download.pytorch.org/whl/cu128 \
  --index-strategy unsafe-best-match "torch>=2.4.0" torchvision torchaudio -r /tmp/req_wan.txt huggingface_hub peft 2>&1 | tail -3
uv cache clean -q 2>/dev/null
python -c "import torch, wan; print('WAN OK', torch.__version__, torch.cuda.is_available())" 2>&1 | tail -1
step "bajar modelo"
# 2026-12-04: a read timeout left a resumed download hanging for 20+ min. Retry in short, bounded attempts
# and clear only stale locks (keeping .cache metadata lets finished files be skipped instantly).
for i in 1 2 3 4; do
  rm -f ./Wan2.2-S2V-14B/.cache/huggingface/download/*.lock
  timeout 600 python -c 'from huggingface_hub import snapshot_download as s; s("Wan-AI/Wan2.2-S2V-14B", local_dir="./Wan2.2-S2V-14B"); print("descargado")' && break
  echo "descarga intento $i falló o se trabó; reintento"
done
PROMPT="A friendly Latina customer-service assistant with wavy shoulder-length brown hair and small pearl earrings, wearing a navy blouse with a small white star logo on the left sleeve, no bracelet, no other jewelry, talks to the camera in a bright modern salon, natural head motion, relaxed shoulders, small open-hand gestures, steady camera."
ffmpeg -v error -y -i "$IN/axira_voz.wav" -t 5 "$IN/axira_voz_5s.wav"
run(){ name=$1 size=$2 steps=$3 aud=$4
  step "generar $name ($size, $steps pasos)"; S=$(date +%s)
  python generate.py --task s2v-14B --size "$size" --ckpt_dir ./Wan2.2-S2V-14B/ --offload_model True --convert_model_dtype \
    --sample_steps "$steps" --prompt "$PROMPT" --image "$IN/axira_frente.jpg" --audio "$aud" --base_seed 1247 --infer_frames 80 \
    --save_file "$OUT/$name.mp4" || echo "$name FALLÓ"
  E=$(( $(date +%s) - S )); echo "{\"run\":\"$name\",\"size\":\"$size\",\"steps\":$steps,\"seconds\":$E}" | tee -a "$OUT/tiempos.jsonl"
  [ -f "$OUT/$name.mp4" ] && ffmpeg -v error -y -i "$OUT/$name.mp4" -i "$aud" -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -shortest "$OUT/${name}_voz.mp4"
}
run A_480p_20pasos 480*832 20 "$IN/axira_voz.wav"
run B_720p_20pasos_5s 720*1280 20 "$IN/axira_voz_5s.wav"
nvidia-smi --query-gpu=memory.used --format=csv >> "$OUT/memoria.txt"; uv pip freeze > "$OUT/pip_freeze.txt"
step "fin"
cd "$WORK" && rm -f resultados_wan.zip && zip -qr resultados_wan.zip resultados_wan && ls -la resultados_wan.zip
kill $WATCH 2>/dev/null; echo "TODO LISTO"
