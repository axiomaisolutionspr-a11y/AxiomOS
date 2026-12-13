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

## 7-dic-2026 — MIT 6.S184 «Introduction to Flow Matching and Diffusion Models» (notas 2025/2026)
Material consultado: notas del curso (arXiv 2506.02070v2), sección 5.1.1 «Classifier-Free Guidance» y sección 5.3
«A Survey of Large-Scale Image and Video Models» (Stable Diffusion 3, Meta Movie Gen Video).

| Concepto del curso | Cómo se aplica en AxiomAI | Estado |
|---|---|---|
| Guía sin clasificador: ũ = (1−w)·u(x\|∅) + w·u(x\|y). Con w > 1 la muestra se ajusta más a la condición y deja de seguir la distribución real | El doblaje con viento (InfiniteTalk, `doblaje-viento`) corrió con `text_scale` 1.0 y la LoRA lightx2v de 4 pasos («cfg_step_distill»): con w = 1 el texto del viento **no se amplifica**. Entre cuadros clave el modelo regenera el pelo casi sin hacer caso al prompt; eso explica que el pelo quede menos vivo que en la toma original de LongCat | **Hipótesis**, sin probar. Prueba: misma toma y audio, sin la LoRA destilada, `text_scale` 3–5, 20–40 pasos; medir con `hair_self_motion.py` (p95 y band_corr) contra la toma de viento original |
| Cada condición puede tener su propia escala (texto y audio son dos «y») | `audio_scale` 2.0 empuja la boca; si se sube el texto sin bajar el audio se puede perder sincronía: medir SyncNet en cada prueba | Pendiente con la prueba de arriba |
| Movie Gen: autoencoder temporal que comprime 8× en tiempo, alto y ancho; video largo por mosaico temporal | El modelo nunca «ve» cada cuadro: el pelo fino y rápido se pierde en la compresión temporal. Para viento conviene entregar tomas cortas, a fps nativo del modelo, y no pedir más detalle que el latente puede guardar | Regla de trabajo |
| SD3: 50 pasos Euler con guía 2–5 | Referencia de costo/calidad: 4 pasos destilados es ~10× más barato pero sin guía real; usar 4 pasos para pruebas de boca y más pasos solo para tomas finales con ambiente (viento) | Regla de trabajo |

## 7-dic-2026 — Dicción de Axira medida sonido por sonido (aprendizaje propio, sin curso)
- Grabación de dicción de Axira (8.7 min, voz creada por Rolando). Transcripción local (faster-whisper small) y
  alineación letra por letra con CTC forzado (wav2vec2-large-xlsr-53-spanish, Apache 2.0) en 48 frases.
- Error medio al ubicar cada sonido en frases de prueba (no usadas para medir): tabla anterior 53 ms, tabla del
  ritmo general 55 ms, tabla sonido por sonido 51 ms (p90 125 / 138 / 131 ms). Un ajuste fino de 14 parámetros
  bajó el error de entrenamiento a 38 ms pero se quedó en 51 ms en prueba: **sobreajuste**; se usaron medianas.
- Lección: con solo el texto, la sincronía ya no mejora mucho (~50 ms ≈ 1.25 cuadros a 25 fps). El siguiente salto
  es sincronizar con el audio real (energía o fonemas del audio que suena), no con el texto.
- Código: `scripts/axira-diccion-alinear.py` y `TIMING_ES` en `app/lib/axira-visemes.mjs` (rama `qa/axira-escenas-20261207`).

Pendientes de los cursos: Harvard CS50 AI semanas 0, 1 y 3; Stanford CS231n (flujo óptico y video, útil para
medir pelo) y CS229; fast.ai; Hugging Face; MIT 6.S184 laboratorios (entrenar un flow matching pequeño).

## 12-dic-2026 — SoulX-FlashHead Lite vs Pro con Axira (medido) y lectura de fuentes
**Medido (T4 gratis de Colab, fp16):**
- Lite: 13 fps (0.52× tiempo real), primer pedazo 1.86 s. Cierres p/b/m 33/48 (69 %).
- Pro: al principio se quedó sin memoria; causa real: CUDA Graphs de `torch.compile` reservaba ~9 GB. Con el modo
  `max-autotune-no-cudagraphs` y `expandable_segments` cabe en 16 GB. 1.7 fps (0.07×). Cierres p/b/m 17/22 (77 %)
  contra 16/22 del Lite en las mismas frases; boca más abierta, dientes definidos, mandíbula más ligada a la boca
  (correlación 0.69–0.71 contra 0.52–0.59). Parpadeo alto: 33–51 por minuto.
- Desfase voz–boca medido por el momento de cierre en p/b/m: mediana +20 ms (Pro) y +40 ms (Lite), dentro de un
  cuadro. **No hace falta correr el audio**: lo que se percibe como «descoordinación» son cierres que faltan o se
  adelantan (dispersión p25 −200 ms en el Pro), no un retraso fijo.
- Código fuente (leído): Pro y Lite son modelos destilados de 4 pasos **sin guía de audio**; la guía
  (`audio_guide_scale = 3.0`) solo existe en el modelo «pretrained/teacher», que no está publicado en Hugging Face.
  Resolución nativa 512 × 512, 33 cuadros por pedazo, 25 fps. No hay perilla de parpadeo.
- Errores míos corregidos: el video de revisión usaba la copia de 16 kHz que FlashHead mete en su mp4 (no la voz
  original de 48 kHz) y la unión de clips con `-c copy` dejó 63 ms de desfase. Regla: mezclar siempre la voz
  original y unir los clips recodificando una sola vez.

**Fuentes consultadas:**
- Bentivoglio et al. 1997 (Mov Disord, 150 personas): parpadeo 17/min en reposo, 26/min conversando, 4.5/min leyendo.
  Brych et al. 2021 (PLoS ONE): el acto motor de hablar sube el parpadeo. Hömke, Holler y Levinson 2018: los
  parpadeos se agrupan al final de las unidades de habla. → Meta para Axira: ~20–30/min, cerca de finales de frase.
- Estado del arte de lip sync 2026 (SyncAnyone, HighSync 512 px, UniSync): la boca precisa se logra con un modelo
  de **corrección de boca** (inpainting de la zona de la boca guiado por audio) encima del video, no subiendo la
  resolución. → Línea de trabajo: FlashHead Pro (cabeza, ojos, identidad) + segunda pasada de boca para lo grabado;
  para en vivo, hace falta un modelo con mejor articulación o entrenar (LoRA) con la voz y la cara de Axira.

## 12-dic-2026 (tarde) — FlashHead en RTX 4090 (Vast) y LatentSync 1.5 sobre Pro (medido)
- Vast RTX 4090 (Suecia, $0.444/h), job flashhead-4090-02, costo total ≈ $0.19. v01 falló: flash-attn 2.8.3 choca con xformers 0.0.31 (acepta 2.7.1–2.8.0); arreglo en bootstrap: probar `import xformers.ops` y quitar flash-attn si choca.
- Velocidad en caliente (la 1.ª respuesta incluye compilar: Pro 533 s, Lite 116 s — hay que precalentar al arrancar):
  - Pro: 13.2 fps, RTF 0.53, primer trozo 2.1 s → NO llega a tiempo real (25 fps) en una 4090.
  - Lite: ~103 fps, RTF 4.1, primer trozo 0.24 s → sí sirve en vivo.
- LatentSync 1.5 (Colab T4; la 1.6 no cupo: OOM) sobre Pro: p/b/m 16/19 vs 15/19, pero nitidez de boca −53 % (Laplaciano 116→54). Descartado. Rolando también prefirió Pro sin LatentSync.
- Diagnóstico de "boca no coordina": no hay atraso global; la "a" abre menos que la "i" en FlashHead (0.09 vs 0.11; v7 LongCat: 0.16) y la boca sigue abierta en pausas a media frase (92–100 %). Problema de articulación del modelo, no de sincronía.
- En la web, las respuestas libres usan el video del saludo sin sonido en bucle (AXIRA_LIVE_FACE=false): por eso no coordinan. Solo las 7 grabadas coordinan.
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
