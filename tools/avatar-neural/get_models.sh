#!/usr/bin/env bash
# Downloads the open models for the neural presenter (needs huggingface.co, hf.co and storage.googleapis.com allowed).
# Licenses: MuseTalk 1.5 (code MIT; model "any purpose, even commercially", trained on HDTF + private data → confirm
# commercialization), sd-vae-ft-mse (MIT), whisper-tiny (Apache 2.0), OpenVoice V2 ONNX (MIT), MediaPipe Face Landmarker (Apache 2.0).
set -euo pipefail
M=${MODELS_DIR:-/home/claude/models}; H=https://huggingface.co
mkdir -p $M/musetalk/{musetalkV15,sd-vae,whisper} $M/openvoice/fp16 $M/mediapipe
get(){ [ -s "$2" ] || curl -fsSL -o "$2" "$1"; }
get $H/TMElyralab/MuseTalk/resolve/main/musetalkV15/musetalk.json $M/musetalk/musetalkV15/musetalk.json
get $H/TMElyralab/MuseTalk/resolve/main/musetalkV15/unet.pth $M/musetalk/musetalkV15/unet.pth
for f in config.json diffusion_pytorch_model.safetensors; do get $H/stabilityai/sd-vae-ft-mse/resolve/main/$f $M/musetalk/sd-vae/$f; done
for f in config.json model.safetensors preprocessor_config.json; do get $H/openai/whisper-tiny/resolve/main/$f $M/musetalk/whisper/$f; done
for f in config.json converter.onnx pipeline.py ref_encoder.onnx; do get $H/moonbox-dev/OpenVoiceV2-ONNX/resolve/main/fp16/$f $M/openvoice/fp16/$f; done
mkdir -p $M/musetalk/taesd  # TAESD (MIT): fast decoder used by musetalk_cpu.py (was missing from this script)
for f in config.json diffusion_pytorch_model.safetensors; do get $H/madebyollin/taesd/resolve/main/$f $M/musetalk/taesd/$f; done
get https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task $M/mediapipe/face_landmarker.task
[ -d ${MUSETALK_SRC:-/home/claude/vendor/MuseTalk} ] || git clone --depth 1 https://github.com/TMElyralab/MuseTalk ${MUSETALK_SRC:-/home/claude/vendor/MuseTalk}
pip install --break-system-packages -q torch==2.9.1 diffusers transformers librosa einops omegaconf accelerate mediapipe soxr soundfile onnxruntime
pip install --break-system-packages -q --no-deps torchvision==0.24.1
echo "Modelos listos en $M"
