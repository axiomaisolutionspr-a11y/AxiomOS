# Licencias (para vender el producto)

| Componente | Licencia | ¿En el producto? |
|---|---|---|
| Código propio (`mouth_retrieval.py`, `behavior.py`, `audit.py`, compositor) | AxiomAI | sí |
| Silero VAD | MIT | sí |
| MediaPipe Face Landmarker / Selfie Segmenter | Apache 2.0 | sí |
| OpenCV, NumPy, ffmpeg (LGPL, sin componentes GPL) | BSD / LGPL | sí |
| MuseTalk 1.5 — código | MIT | sí |
| MuseTalk 1.5 — pesos | entrenados con HDTF y otros | **revisión legal antes de vender** |
| Kokoro (voz) / OpenVoice V2 | Apache / MIT | sí |
| Stable Diffusion 1.5 + LCM-LoRA (fondos) | CreativeML OpenRAIL-M / OpenRAIL++ | sí, con restricciones de uso |
| EchoMimic V1/V2/V3 | Apache 2.0 | candidato (GPU) |
| LivePortrait (código del repositorio KlingAIResearch/LivePortrait, commit 9b294b3, y pesos de huggingface.co/KlingTeam/LivePortrait, licencia `mit` en la tarjeta del modelo) | MIT | **sí, en uso desde 3-dic** con `tools/avatar-portrait/liveportrait_cpu.py`, que **no importa ni descarga InsightFace** (detector reemplazado por MediaPipe) |
| Audio2Face-3D | SDK MIT; modelos NVIDIA Open Model License | candidato (3-D / tiempo real) |
| SyncNet (VGG) | pesos de investigación | solo evaluación interna, no en el producto |
| Wav2Lip | no comercial | **no** |
| SadTalker (Basel Face Model) | no comercial | **no** |
| Hallo/Hallo2 | pesos MIT, pero InsightFace y CodeFormer no comerciales | **no** sin reemplazar esas piezas |
| EMAGE (SMPL-X/FLAME) | modelos corporales no comerciales | **no** |
| InsightFace, CodeFormer, MatAnyone, Depth Anything V2 Base/Large | no comerciales | **no** |

**Grabaciones de personas**: solo con autorización (Rolando: autorizado; Axira y Alex: imágenes y
autorización pendientes de material nuevo). Las bibliotecas viven fuera de git
(`~/axiomai-studio/biblioteca/<personaje>/`) y no se envían a servicios externos.
