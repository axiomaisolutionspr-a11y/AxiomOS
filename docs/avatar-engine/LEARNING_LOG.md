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

## 3-dic-2026 (tercer ciclo) — Harvard CS50's Introduction to AI with Python
Material consultado: notas de la semana 2 "Uncertainty" (https://cs50.harvard.edu/ai/notes/2/) y semana 4
"Learning" (https://cs50.harvard.edu/ai/notes/4/). Lista de semanas: Search, Knowledge, Uncertainty,
Optimization, Learning, Neural Networks, Language.

| Concepto del curso | Cómo se aplicó en AxiomAI | Resultado medido |
|---|---|---|
| Modelo oculto de Markov: estados ocultos que producen observaciones; modelo de transición; modelo de sensor (emisión); tarea "explicación más probable" | `mouth_retrieval.py` es un HMM: estado oculto = cuadro real de la biblioteca; observación = forma de boca que dibuja MuseTalk; emisión = distancia de forma; transición = continuidad (seguir al cuadro siguiente es barato, saltar caro); Viterbi = explicación más probable | ya validado en Rolando (compuerta 9/9). El curso confirmó el diseño; no hizo falta cambiarlo |
| Vecino más cercano / k vecinos | La búsqueda guarda los k = 60 candidatos más cercanos por cuadro antes de Viterbi (el curso advierte del costo de comparar con todo) | 1368 cuadros × 351 sin problemas de memoria |
| Regresión, pérdida L2, regularización (costo = pérdida + λ·complejidad) | `calibrate_articulation.py`: aprende la apertura real de Axira desde su propio video (MuseTalk reconstruye el video con su propio audio = verdad de terreno) | MuseTalk sigue a la Axira real con correlación 0.75 y abre 32 % menos (0.108 vs 0.158) |
| Validación cruzada k-fold | 5 bloques de tiempo contiguos (cuadros vecinos no son independientes) | ridge (λ = 1) ganó en datos no vistos; el ajuste por momentos que yo esperaba mejor **no** ganó con 130 cuadros — se respetó el dato |
| Sobreajuste | Con 5 s de video no se ajusta nada más complejo que una recta | — |

Lección propia (no del curso): la regresión L2 predice la apertura *más probable* y, si la correlación es
menor que 1, achica la pendiente ("dilución por regresión"). Para animar importa la *cantidad* de movimiento;
por eso se probó el ajuste por distribución y se decidió con validación cruzada, no por intuición.

## Cursos del prompt maestro (Harvard CS50, Stanford CS231n/CS229, MIT Flow Matching, fast.ai, Hugging Face)
Harvard CS50 AI: semanas 2 y 4 consultadas y aplicadas (arriba). Pendientes: semana 5 (redes neuronales)
y 6 (lenguaje); Stanford CS231n/CS229, MIT Flow Matching, fast.ai, Hugging Face. Son gratis y públicos. Cuando una técnica concreta los necesite (por
ejemplo, entrenar un adaptador de identidad para Axira o flow matching para video), se anotará aquí qué
unidad se usó y qué cambió en el proyecto.
