# Fichas de fuentes (consultadas el 3-dic-2026, ciclo P0)

Estado: **C** = abierta y leída en lo pertinente · **D** = código descargado e inspeccionado (no ejecutado salvo
donde se dice) · **E** = ejecutado aquí · **L** = acceso limitado o fallido. "Abierta" no significa "leída completa".
Ningún texto de terceros se copió: todo es resumen propio.

| Fuente | URL | Estado | Licencia (lo que dice la fuente) | Lo útil para AxiomAI | Límite |
|---|---|---|---|---|---|
| MuseTalk 1.5 | github.com/TMElyralab/MuseTalk | C (y en uso desde 2-dic) | Código MIT; pesos "para cualquier fin, incluso comercial"; datos de prueba de internet solo investigación; componentes con su propia licencia | Cara a 256×256; recomienda video a 25 fps; usa whisper-tiny, sd-vae-ft-mse, UNet de SD 1.4, S3FD, face-parsing, DWPose | Sus propias limitaciones declaradas: resolución 256 no al límite, identidad (bigote, forma de labios) no siempre se conserva, temblor por generar cuadro a cuadro. Coincide con nuestra falla de nitidez |
| LatentSync 1.6 | github.com/bytedance/LatentSync | C + D + E (solo su evaluador SyncNet) | Código Apache 2.0; pesos `openrail++` (tarjeta HF) | Entrenado a 512×512 "para mitigar el borroso"; VRAM mínima 18 GB (1.6) / 8 GB (1.5); `inference_steps` 20–50, `guidance_scale` 1.0–3.0; trae SyncNet con 94 % de acierto en VoxCeleb2 y HDTF | **En inferencia detecta caras con InsightFace** (`latentsync/utils/face_detector.py`), cuyos modelos son no comerciales → para producto habría que cambiar el detector |
| Wan 2.2 | github.com/Wan-Video/Wan2.2 | C + D | Apache 2.0 (repo y tarjeta de S2V) | S2V-14B (voz+imagen→video, 480P/720P, `720*1280` vertical, largo = audio, ≥ 80 GB VRAM con `--offload_model True --convert_model_dtype`); Animate-14B (personaje + video guía); TI2V-5B (≥ 24 GB, 720P a 24 fps, 5 s en < 9 min en una GPU de consumo) | S2V pesa 49.1 GB; Animate no nombra sus modelos de pose/cara ni su licencia |
| EchoMimicV2 | github.com/antgroup/echomimic_v2 | C | Código Apache 2.0; **pesos sin licencia declarada**; aviso "intended for academic research" | Medio cuerpo con manos guiado por audio + pose; versión acelerada ~50 s por 120 cuadros en A100 | No apto para vender con lo publicado; solo laboratorio |
| EMAGE (CVPR 2024) / PantoMatrix | arxiv.org/abs/2401.00374 · github.com/PantoMatrix/PantoMatrix | C | Página sin licencia visible para código, pesos ni BEAT2 | Gestos de cuerpo, manos y cara desde el audio, salida SMPL-X + FLAME (convertible a ARKit/BVH); scripts `test_emage_audio.py` | SMPL-X/FLAME tienen licencias propias no comerciales; no se descarga |
| NVIDIA Audio2Face (open source 2025) | developer.nvidia.com/blog/nvidia-open-sources-audio2face-animation-model/ | C | El blog no dice licencias (registro previo en LICENSES.md: SDK MIT, modelos NVIDIA Open Model License — verificar) | SDK, plugins Maya/UE5, modelos de regresión v2.2 y difusión v3.0, Audio2Emotion, framework de entrenamiento; tiempo real | Es para rig 3-D, no para video de una persona real; útil para la ruta 3-D del CRM (Axira Live) |
| Stanford CS224S (primavera 2025) | web.stanford.edu/class/cs224s/semesters/2025-spring/syllabus | C | — | Fonética articulatoria (clase 2), TTS y su evaluación (3–6), ASR con HMM/CTC/Whisper (9–11), habla más allá del inglés y variedades poco representadas (14–15) → base para el es-PR | El temario no trata alineación forzada ni habla audiovisual; tareas solo con fechas |
| Montreal Forced Aligner | montreal-forced-aligner.readthedocs.io | C (índice) · L (página del modelo en español falló) | No visible en el índice | Alineación forzada con diccionario; desde 3.4 integra modelos de Hugging Face | Falta confirmar modelo español y su licencia → pendiente |
| MediaPipe Pose Landmarker | developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker | E (modelo `pose_landmarker_lite`) | Apache 2.0 | Hombros, codos, muñecas, caderas con visibilidad: usado en `tools/avatar-qa/torso.py` | El punto medio de los hombros tiembla ~0.02 anchos/s aun con el torso congelado: no sirve solo |
| RunPod (precios) | runpod.io/pricing | C | — | RTX 4090 desde $0.34/h, A100 80 GB desde $1.39/h, H100 desde $2.89/h; cobro por minuto | La red de esta sesión **no llega** a runpod.io (bloqueado por la lista de dominios permitidos) |

## Pendientes de abrir (del índice del prompt)
MIT 6.S184 2026, Holderrieth y Erives (notas de flow matching), CS231n tareas, CS348E, CMU IDeATe, fast.ai,
Hugging Face Audio/Diffusion, Google Vids, Steve AI tutoriales, Google AI Motion Lab, Nano Banana, Gemini Omni,
Veo, HeyGen/Synthesia/Runway docs, Diffusers, Remotion, Hallo/Hallo2, VideoReTalking, LTX-Video, VBench, ANGIE,
BEAT. Se abrirán cuando su fase lo pida (P2 imagen, P3 video, P4 editor), no todos a la vez.
