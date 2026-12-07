# Registro de modelos (3-dic-2026)

Aprobación: **producto** = se puede usar en lo que vendemos · **laboratorio** = solo pruebas internas ·
**bloqueado** = no se usa. Cambiar de estado exige anotar por qué en `docs/avatar-engine/LICENSES.md`.

| Modelo | Versión / origen | Para qué | Dónde corre | Estado | Notas |
|---|---|---|---|---|---|
| MuseTalk | 1.5, HF TMElyralab/MuseTalk | boca (lip sync) 256 px | CPU (~1–2 s/cuadro) | producto, con revisión legal de pesos (HDTF) | `tools/avatar-neural/musetalk_cpu.py` |
| TAESD | madebyollin/taesd | decodificador rápido para MuseTalk | CPU | producto (MIT) | faltaba en `get_models.sh` hasta el 3-dic |
| LivePortrait | KlingTeam/LivePortrait (MIT) | cabeza, ojos, cejas desde una foto | CPU (~9 s/cuadro con pegado) | producto | sin InsightFace (`liveportrait_cpu.py`) |
| MediaPipe Face Landmarker | float16 v1 | auditoría, recortes | CPU | producto (Apache 2.0) | |
| MediaPipe Pose Landmarker | lite | auditoría del torso | CPU | producto (Apache 2.0) | `tools/avatar-qa/torso.py` |
| Silero VAD | paquete `silero-vad` | silencios | CPU | producto (MIT) | |
| Kokoro-82M | int8 ONNX v1.0 | voz | CPU | producto (Apache 2.0) | |
| OpenVoice V2 | ONNX fp16 | clonación de voz | CPU | producto (MIT) | |
| SyncNet + S3FD | vía ByteDance/LatentSync-1.6 (openrail++) | medir sincronía | CPU | laboratorio/QA | `tools/avatar-qa/syncnet_conf.py` |
| LatentSync | 1.6 (512 px), openrail++ | boca más nítida | GPU ≥ 18 GB | laboratorio | usa InsightFace al inferir → reemplazar detector antes de producto |
| Wan2.2-S2V-14B | Apache 2.0, 49.1 GB | voz + imagen → video con cuerpo | GPU 80 GB | laboratorio (candidato a producto) | prueba preparada en `lab/gpu/run.sh` |
| Wan2.2-Animate-14B | Apache 2.0 | personaje + video guía | GPU | laboratorio | revisar modelos auxiliares de preprocesado |
| Wan2.2-TI2V-5B | Apache 2.0 | texto/imagen → clip 720P | GPU 24 GB | laboratorio (fase P3) | |
| EchoMimicV2 | pesos sin licencia, aviso académico | medio cuerpo con manos | GPU | **bloqueado** para producto | |
| EMAGE / BEAT2 / SMPL-X / FLAME | sin licencia visible / no comerciales | gestos 3-D | GPU | **bloqueado** | referencia de diseño solamente |
| Audio2Face | SDK y modelos NVIDIA (licencias por confirmar) | rig 3-D en tiempo real | GPU | investigado | ruta de Axira Live |
