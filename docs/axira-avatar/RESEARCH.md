# Auditoría e investigación

## 1. Auditoría del motor anterior (PR #146, commit abbbfc1)
Se revisó `AxiraFace.tsx`, `axira-visemes.mjs` y las imágenes `public/axira/face/*`.

| Síntoma reportado | Causa raíz encontrada | Corrección en v2 |
|---|---|---|
| **Nariz se deforma** | La máscara que reemplazaba la boca empezaba en y≈305 del video original y la punta de la nariz está en y≈338: el parche incluía la nariz de otro cuadro. Además, los cuadros se alineaban con puntos faciales LBF que se mueven con la boca. | Parche **solo de labios y mandíbula**, con borde superior debajo de la nariz. Alineación con puntos estables (ojos, cejas, puente de la nariz) por ORB + RANSAC. Medido: **0 píxeles cambiados** en la zona de nariz/ojos (ver TEST_RESULTS). |
| **Boca muy rápida / exagerada** | Un visema por letra, cambio cada ~50–90 ms con fundido fijo de 55 ms; la “A” venía de cuadros donde Axira se estaba **riendo** (boca muy abierta). | Keyframes solo en vocales y en consonantes visibles (M/B/P, F/V, S); mezcla ponderada continua con suavizado de ataque/caída; “A” de un cuadro de habla normal y tope `maxOpen`. |
| **Labios no coinciden con las palabras** | Chrome (voces de Google) y Chrome Android **no envían eventos de palabra**; el motor corría solo con un estimado y la velocidad aprendida era global para todas las voces. | Frases cortas (`chunkChars`) para re-sincronizar al inicio de cada una; velocidad aprendida **por voz**; salto a la palabra exacta cuando la voz sí envía eventos (Edge, Safari, voces locales). |
| **Aspecto no humano / identidad distorsionada** | Cambio de color e iluminación entre parches; cortes duros entre formas. | Sin corrección de color (se probó y oscurecía); los parches salen del mismo plano y se mezclan con borde difuminado; cabeza con movimiento sutil independiente del audio. |
| **El video se movía aparte de la voz** (antes de #146) | El video en bucle no tenía relación con lo que se decía. | Ya se resolvió en #146 al pasar a visemas; v2 mantiene ese enfoque. |

## 1b. Diagnóstico completo por síntoma (v2.3, 1 dic 2026)
Estado de cada problema reportado. "Producción" = lo que ven hoy los clientes (v1, commit abbbfc1); v2/v2.3 están en Preview (PR #147).

| Problema | Causa técnica | Corrección | Estado medido |
|---|---|---|---|
| La boca se mueve demasiado rápido | v1: un visema por letra, cambio cada 50–90 ms | v2: keyframes solo en vocales y consonantes visibles + suavizado ataque/caída | v2 ✔ |
| Los labios no coinciden con las palabras | (a) reloj estimado sin audio; (b) **nuevo hallazgo**: números, precios, teléfonos, piezas y siglas se animaban como letras (“787-450-3679” son 30 sílabas habladas) | (a) reloj del audio (`audio-align.mjs`); (b) forma hablada (`spoken.mjs`) | 21 ms mediana por palabra (antes 176–281 ms) |
| La nariz se deforma | v1: el parche de la boca incluía la nariz de otro cuadro | v2: parche solo labios/mandíbula, alineado en ojos/cejas/puente | 0 píxeles cambiados fuera del parche |
| Partes del rostro se mueven mal | Mismo parche v1 + alineación con puntos que se mueven con la boca | v2: ORB + RANSAC en rasgos estables | v2 ✔ |
| Mandíbula exagerada | La “A” venía de un cuadro de risa | v2: “A” de habla normal + `maxOpen`; v2.3: apertura modulada por la energía real de cada vocal | v2.3 ✔ |
| Expresiones no naturales | Solo cambia la boca; sin parpadeos en el video fuente | Movimiento de cabeza independiente (v2). Parpadeo: requiere video fuente con parpadeos | Parcial (limitación conocida) |
| Transición poco fluida | v1: corte duro de 55 ms entre imágenes | v2: mezcla ponderada continua + coarticulación | v2 ✔ |
| La boca sigue moviéndose sin sonido | Reloj estimado: no sabe cuándo calla la voz; v2 limitaba a 260 ms tras el final, pero no detecta pausas internas | v2.3: detección de silencios en el audio; reposo en todo silencio ≥ 120–150 ms | 0–0.09 % del silencio con boca abierta (antes 21 %, 64 % con pausas) |

**Lo que falta para que Axira en vivo (CRM/web) tenga siempre el reloj del audio:** una voz que entregue audio. Hoy usa la voz del navegador (gratis, sin audio accesible) y, si se configura, Azure (con visemas exactos). Opciones y costos en COSTS.md.

## 2. Tecnologías evaluadas
| Tecnología | Qué hace | Licencia | ¿Uso comercial? | Costo / requisitos | Decisión |
|---|---|---|---|---|---|
| NVIDIA Audio2Face-3D | Audio → blendshapes ARKit de alta calidad | NVIDIA Open Model License | Sí | GPU NVIDIA en servidor | Futuro, para avatar 3D; hoy no hay GPU |
| Azure Speech (visemas) | Voz neural + evento de visema con tiempo exacto del audio | Servicio pagado (0.5 M caracteres/mes gratis) | Sí | Cuenta Azure del dueño | **Recomendado** como siguiente paso para sincronía exacta (reloj de audio); requiere autorización |
| MediaPipe Face Landmarker | 478 puntos faciales + blendshapes | Apache 2.0 | Sí | Navegador; descarga del modelo | Útil para un constructor futuro; la descarga del modelo está bloqueada en este entorno |
| ARKit blendshapes | Estándar de 52 formas faciales | Especificación de Apple | Sí (como estándar) | — | Formato objetivo si se crea un avatar 3D |
| Web Audio API | Análisis de volumen y reloj de audio | Estándar web | Sí | Gratis | Se usará como reloj cuando la voz entregue audio; el volumen sería solo complemento |
| Three.js | Render 3D | MIT | Sí | Gratis | Solo si se crea un avatar 3D |
| Rhubarb Lip Sync | Audio → visemas (Preston Blair) | MIT | Sí | Proceso offline; necesita el audio | Válido con voces de servidor; no aplica a la voz del navegador (no hay acceso al audio) |
| LivePortrait | Anima un retrato | Código MIT, **modelos InsightFace no comerciales** | **No** sin reemplazar modelos | GPU | Descartado |
| MuseTalk | Lip sync de video en tiempo real | CreativeML OpenRAIL-M | Con restricciones de uso | GPU | Descartado por costo de GPU |
| Wav2Lip | Lip sync de video | **No comercial** | **No** | GPU | Descartado |
| SadTalker | Cabeza parlante desde foto | Apache 2.0, pero depende de Basel Face Model (no comercial) | **No** | GPU | Descartado |
| dlib / OpenCV LBF 68 puntos | Puntos faciales | Modelos entrenados con iBUG 300-W (no comercial) | **No** | — | Solo se usó para el análisis del prototipo; **reemplazado por ORB** |
| OpenCV ORB + RANSAC | Alineación por rasgos estables | Apache 2.0 | Sí | Gratis | **Usado** en el constructor |
| Kokoro TTS | Voz neural con español | Apache 2.0 | Sí | Servidor propio (CPU/GPU) | Opción futura de voz propia; en el navegador (WASM) es demasiado lento |
| HeadTTS | Voz + visemas en navegador | MIT | Sí | Solo inglés | Descartado (no tiene español) |
| espeak-ng | Voz sintética con tiempos por palabra | GPL | Solo como herramienta de QA (no se distribuye) | Gratis | **Usado solo en pruebas** como voz real con tiempos medibles |

### Agregadas en v2.3
| Tecnología | Qué hace | Licencia | ¿Uso comercial? | Requisitos | Decisión |
|---|---|---|---|---|---|
| Alineación forzada propia (`audio-align.mjs`) | Guion + audio → tiempos de cada sonido | Propia | Sí | Navegador o Node, ~16 ms/s de audio | **Usada** (reloj del audio) |
| Montreal Forced Aligner 3 | Alineación forzada de referencia (Kaldi) | Código MIT; modelo español CC-BY-4.0 | Sí (con atribución del modelo) | Python/Kaldi en servidor | Futuro para videos si se necesita precisión de fonema |
| LatentSync 1.6 (ByteDance) | Lip sync generativo de video (difusión) | Código Apache 2.0; pesos OpenRAIL | Sí, con restricciones de uso OpenRAIL | GPU ≥ 8 GB, offline | Futuro para videos premium con GPU |
| MuseTalk 1.5 | Lip sync de video en tiempo real (256×256) | Código MIT; modelo con uso comercial permitido según su tarjeta (metadatos OpenRAIL-M); dependencias con licencias propias | Sí, revisando dependencias | GPU | Candidato si se contrata GPU (antes figuraba como descartado por costo) |
| Hallo / Hallo2 (Fudan) | Retrato que habla desde foto + audio | Usa modelos de análisis facial de terceros (InsightFace) | Revisar: los modelos InsightFace no son comerciales | GPU tipo A100 | Descartado por ahora |
| EMO (Alibaba) | Retrato expresivo desde audio | Código no publicado (a la fecha de la investigación) | — | — | No disponible |
| SyncNet (LSE-D / LSE-C) | Métrica de sincronía | Por verificar | Solo evaluación | Descarga de pesos | No se pudo descargar aquí; se midió con verdad de terreno |
| espeak-ng | Voz sintética con tiempos exactos de fonemas | GPL v3 | Solo herramienta interna de QA | — | **Usado solo para medir** |
| Web Audio API | Reloj de reproducción y latencia de salida | Estándar | Sí | Navegador | **Usado** |

## 3. Coarticulación (base teórica aplicada)
En el habla real la boca anticipa el siguiente sonido y no vuelve a cerrar entre letras. Se aplican tres reglas conocidas: las vocales son los “anclajes” de forma; las bilabiales M/B/P **sí** obligan a cerrar los labios (si no, se nota); las demás consonantes (t, d, n, l, r, k, g) apenas se ven y solo añaden tiempo. Entre keyframes se interpola con `smoothstep`, y el render suaviza otra vez con constantes de ataque (abrir) y caída (cerrar) distintas, como los músculos reales.

## 4. Conclusión (actualizada v2.3)
El motor ya tiene reloj del audio para todo lo que tenga audio real (videos, grabaciones, voces de servidor). Medido: mediana 21 ms, 78 % de las palabras bajo 50 ms, sin deriva y sin movimiento en silencios, sin GPU ni costo. La voz del navegador queda como respaldo gratuito con reloj estimado.

### Conclusión anterior (v2.0)
Con la voz del navegador (gratis) no hay acceso al audio, así que la mejor sincronía posible es por eventos (frase y palabra) más un modelo de duración. Para bajar a menos de 80 ms en **todas** las voces se necesita un motor que entregue audio con tiempos (Azure visemas o Kokoro en servidor). El motor ya tiene la interfaz `VoiceEngine` para conectarlo sin tocar el render.
