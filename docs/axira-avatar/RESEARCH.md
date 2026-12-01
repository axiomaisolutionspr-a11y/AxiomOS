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

## 3. Coarticulación (base teórica aplicada)
En el habla real la boca anticipa el siguiente sonido y no vuelve a cerrar entre letras. Se aplican tres reglas conocidas: las vocales son los “anclajes” de forma; las bilabiales M/B/P **sí** obligan a cerrar los labios (si no, se nota); las demás consonantes (t, d, n, l, r, k, g) apenas se ven y solo añaden tiempo. Entre keyframes se interpola con `smoothstep`, y el render suaviza otra vez con constantes de ataque (abrir) y caída (cerrar) distintas, como los músculos reales.

## 4. Conclusión
Con la voz del navegador (gratis) no hay acceso al audio, así que la mejor sincronía posible es por eventos (frase y palabra) más un modelo de duración. Para bajar a menos de 80 ms en **todas** las voces se necesita un motor que entregue audio con tiempos (Azure visemas o Kokoro en servidor). El motor ya tiene la interfaz `VoiceEngine` para conectarlo sin tocar el render.
