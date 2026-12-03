# Registro de aprendizaje

Regla: aquí solo se anota lo que de verdad se consultó o se probó. No hay cursos "completados".

## 3-dic-2026
| Material | Qué se usó | Mejora concreta |
|---|---|---|
| Bregler et al., *Video Rewrite* (SIGGRAPH 1997); Suwajanakorn et al., *Synthesizing Obama* (SIGGRAPH 2017) | Idea de recuperar bocas reales y elegir la secuencia con continuidad | `mouth_retrieval.py`: mancha borrosa 1.38 → 2.22 |
| Silero VAD (repositorio y README) | Detección de habla sin torchaudio | Silencios reales en auditoría, recuperación y conducta |
| MediaPipe Face Landmarker (documentación) | Blendshapes y matriz de la cabeza para medir parpadeo, mirada, expresión, giro | `audit.py` |
| LivePortrait (código, `live_portrait_pipeline.py`, `cropper.py`, `crop.py`) | Cómo calcula el movimiento relativo, qué índices son labios/ojos, dónde entra InsightFace | Axira de frente sin InsightFace; plantilla de movimiento ajustada |
| Literatura de parpadeo y movimiento de cabeza (Nakano 2009; Munhall 2004; McNeill 1992) | Reglas de `behavior.py` | parpadeo 0 → 12.8/min en Rolando |

## Cursos del prompt maestro (Harvard CS50, Stanford CS231n/CS229, MIT Flow Matching, fast.ai, Hugging Face)
No se estudiaron en este ciclo. Son gratis y públicos. Cuando una técnica concreta los necesite (por
ejemplo, entrenar un adaptador de identidad para Axira o flow matching para video), se anotará aquí qué
unidad se usó y qué cambió en el proyecto.
