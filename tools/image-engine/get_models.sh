#!/usr/bin/env bash
# Modelos gratis del Image Engine (uso comercial). Se guardan fuera de git.
set -e
pip install --break-system-packages -q onnxruntime huggingface_hub "rembg[cpu]" opencv-python
mkdir -p "$HOME/.cache/axiomai-image"
HF_HUB_DISABLE_XET=1 python3 -c "from huggingface_hub import hf_hub_download; print(hf_hub_download('Carve/LaMa-ONNX','lama_fp32.onnx',local_dir='$HOME/.cache/axiomai-image'))"
