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

## 3-dic-2026 (cuarto ciclo) — Harvard CS50 AI, semanas 5 y 6
Material consultado: notas de la semana 5 "Neural Networks" (https://cs50.harvard.edu/ai/notes/5/) y de la
semana 6 "Language" (https://cs50.harvard.edu/ai/notes/6/). Con esto quedan consultadas 2, 4, 5 y 6.

| Concepto del curso | Cómo se aplicó en AxiomAI | Resultado medido |
|---|---|---|
| Convolución: un núcleo (kernel) que se desliza y suma vecinos ponderados | Detector de parpadeo de `audit.py`: la señal de párpado (blendshape) se resta de su línea base de 1.5 s y se convoluciona en el tiempo con un núcleo con forma de parpadeo (triángulo de ~0.3 s) = filtro adaptado; picos sobre 5× el ruido | Video v4 de Axira: parpadeo real en cuadros 59–61 (verificado a ojo). Regla absoluta anterior: 0; nueva: 1. Videos sin parpadeo (Rolando fuente, Axira fuente): 0 y 0 con ambas |
| Redes convolucionales (filtros aprendidos, pooling) | Entender por qué LivePortrait mueve "puntos implícitos": sus 21 puntos salen de un extractor convolucional, no son puntos de la cara; por eso hubo que calibrar cuáles cierran ojos (11/13/15/16) y suben cejas (1/2) | Calibración en Axira: valor relativo 12–18 cierra los ojos; ≥ 24 ya es mueca |
| Sobreajuste | Las reglas de oraciones se ajustaron con 20 frases y se probaron una sola vez con 12 frases nuevas que no se usaron para ajustar | ver abajo |
| Tokenización (cortar en oraciones/palabras; problemas con "Mr.", apóstrofos, puntos) | `tools/avatar-portrait/sentences.py`: corta oraciones en ES/EN respetando abreviaturas (Sr., Dra., EE. UU., a.m.), decimales, dominios, "…" y ¿…? | Conjunto de ajuste: 20/20 (el corte ingenuo: 12/20). Conjunto nuevo: **10/12** (ingenuo 6/12); fallan "P.R." al final y un "…" seguido de minúscula |
| Modelos de Markov / atención: qué partes de la entrada importan en cada salida | Cejas con intención: cada pregunta se ubica con los tiempos de palabra del alineador propio (`word_times.mjs`) y las cejas suben sobre sus últimas ~3 palabras (donde sube la entonación), no en todo el tramo | Plan de prueba: preguntas en 5.2–6.1 s y 11.8–13.6 s del audio de 16.6 s |

Notas honestas:
- El detector nuevo de parpadeo se validó con pocos videos (3 con verdad a ojo + los parpadeos planificados del
  cuerpo largo). Las grabaciones privadas de Rolando no estaban en esta sesión; hay que repetir la validación
  con ellas antes de cambiar umbrales otra vez.
- El alineador ubicó la palabra "hoy" ~0.3 s tarde en la prueba; la ceja de esa pregunta dura un poco más.

Pendientes de los cursos: Stanford CS231n/CS229, MIT Flow Matching, fast.ai, Hugging Face (se usarán cuando una
técnica concreta lo pida, por ejemplo entrenar un adaptador de identidad o flow matching para video con GPU).

## 12-dic-2026 — Ruta de aprendizaje y lecciones 1 y 2
Pedido de Rolando: que Claude siga una ruta de aprendizaje profesional. Se creó `RUTA_DE_APRENDIZAJE.md` (mapa de competencias, núcleo y especialidades, herramientas verificadas, proyectos de Axira y REGISTRO).

Qué se consultó de verdad: resúmenes y fragmentos de artículos y documentación oficial mediante búsqueda web. **No** se tomaron cursos completos ni se leyeron libros enteros.
- **Lección 1, actuar al hablar** (`HUMAN_BEHAVIOR.md`): parpadeo (Bentivoglio 1997; Brych 2021; Hömke 2018), cejas y acento tonal (2023), cabeza y sílaba acentuada (Esteve-Gibert 2017).
- **Lección 2, habla visible del español de PR** (`HABLA_VISIBLE_ES_PR.md`): visemas (11–15; 20 para el español según Fernández-López y Sukno 2017), aspiración de /s/, lateralización de /r/, erre velar, seseo.
- **Herramientas verificadas:** Blender 5.0/5.1, licencia de MetaHuman, Audio2Face-3D de código abierto, MFA en español, avatares gaussianos.

Hallazgo para el motor (hipótesis por probar): `behavior.py` usa 14 parpadeos/min al hablar; la literatura da 26/min de promedio en conversación, con mucha variación entre personas.

## 12-dic-2026 — Lección 3: conversar en vivo
Qué se consultó de verdad: resúmenes de Stivers et al. 2009 (PNAS) y Levinson y Torreira 2015 sobre tiempos entre turnos (~200 ms; latencia de producción ≥600 ms). No se leyeron los artículos completos.
Aplicado: presupuesto de tiempo para Axira en vivo (< 1.5 s hasta la primera palabra) y criterio de llenar la espera con conducta de escucha (video r0 en QA). Pendiente medirlo. Ver `CONVERSACION_EN_VIVO.md`.
## 12-dic-2026 — Primera aplicación de la lección 1 a Axira (v8)
Se midió el saludo de Axira v7 (6.9 s, voz aprobada) contra las reglas de la lección 1:
- Parpadeo: ≈ 61/min, verificado a ojo; el promedio en conversación es ~26/min.
- Cierres p/b/m: 4/4.
- Cabeza: 21° de rango vertical.

Con `blink_edit.py` se quitaron 4 parpadeos y quedaron 3 en cortes de frase (26/min).

Aprendizaje: un video generado puede tener conducta poco natural aunque la boca esté bien. Se audita también la conducta, no solo los labios.
