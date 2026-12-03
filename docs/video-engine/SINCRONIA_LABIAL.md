# Sincronía labial y rostro natural — diagnóstico, pruebas y configuración (2-dic-2026)

Respaldo antes de estos cambios: commit `22fc4bb` (rama QA `feat/axira-avatar-engine`, tag local `respaldo-antes-lipsync-v3`) y copia del script anterior en `/tmp/ls/musetalk_cpu_v2_respaldo.py`.

## 1. Cómo se midió (no "a ojo")
`tools/avatar-neural/lipsync_metrics.py video.mp4 [--ref fuente.mp4] [--text "lo que dice"]` — MediaPipe (478 puntos) + el audio:

| Métrica | Qué dice | Persona real (video de Rolando) |
|---|---|---|
| `jitter` | temblor de la boca entre cuadros (más bajo = más suave) | 0.037 |
| `opening_range` | cuánto abre la boca | 0.154 |
| `pause_closed` | % de cuadros en silencio con la boca cerrada | — |
| `labial_closed` | % de p/b/m/v (alineador propio) en que los labios se cierran | — |
| `leak_corr` | cuánto sigue la boca al habla ORIGINAL del video fuente (≈0 = nada) | 0 |
| `lag_ms`, `corr` | desfase y correlación boca–voz. **Ojo:** en habla real da solo 0.13, así que es una señal débil | 0.13 |
| `nose_drift_px` | movimiento de la nariz respecto a los ojos frente al video fuente | 0 |

`tools/avatar-neural/compare_video.sh antes.mp4 despues.mp4 salida.mp4 "w:h:x:y"` arma el video lado a lado con audio y la misma comparación a 50% de velocidad recortada a la boca.

## 2. Diagnóstico de `rolando_neural2.mp4` (8.6 s, 25 fps) y de Axira
Revisado con métricas, cuadro por cuadro y en el código:

| Problema visto | Medida | Causa encontrada en el código |
|---|---|---|
| Boca "rápida", descoordinada (sobre todo Axira) | Axira: la boca seguía al habla original del video fuente (leak 0.60–0.68) más que a la voz nueva (0.10–0.24) | MuseTalk usaba **el mismo cuadro** (con la boca abierta de la grabación original) como referencia; el modelo se entrenó con referencias de **boca distinta** (arXiv 2410.10122, `pose_similarity_and_mouth_dissimilarity`). Además mi mezcla devolvía tono y textura del original hasta los labios. |
| Temblor | jitter 0.066 (real 0.037) | cada cuadro se genera por separado (limitación declarada en el README de MuseTalk) |
| No se queda quieta en pausas | pausas cerradas 13–33% | no había ningún tratamiento de silencios |
| Boca borrosa/rosada, "mancha" | visual | el modelo trabaja la cara a 256 px; decodificador rápido; color de labios propio del modelo |
| Nariz | deriva 2.3 px (Axira) / 4.3 px (Rolando) | la máscara empieza debajo de la nariz; la deriva medida es pequeña y en gran parte ruido de MediaPipe; **la nariz no se deforma** en las capturas |
| p/b/m | Rolando: 7/7 se cierran | no era el problema principal en ese video |
| fps / audio | correcto: todo a 25 fps, audio a 16 kHz para Whisper, `audio_index = floor(f·50/fps)` | — |

El motor viejo de fotos-visema (que deformaba la nariz con warping 2D) ya no se usa para personajes con video fuente.

## 3. Cambios (todos en `tools/avatar-neural/musetalk_cpu.py`, activos por defecto)
1. **Referencia con boca cerrada y pose parecida** (`--ref-mode closed`): de los cuadros del video fuente con la boca más cerrada (25%), para cada cuadro se usa el de pose más parecida (10 puntos de MediaPipe). Leak 0.60 → 0.02–0.10.
2. **Mezcla v3** (`--blend v3`): en la zona de la boca no entra nada del habla original; la textura de barba y poros alrededor de la boca se toma del **cuadro de referencia cerrado alineado** (afín con nariz, mejillas y ojos), así no queda un óvalo liso.
3. **Pausas** (`--pause-close 1.0`): silencios de ≥160 ms → la boca va suavemente (rampas de 80 ms) a la referencia cerrada. Axira: 13% → 76% de pausas cerradas. La transición se hace **en el espacio latente** del modelo (se decodifica una sola boca coherente); mezclar dos bocas ya decodificadas daba una boca doble y borrosa y un parpadeo nítido/suave.
4. **p/b/m/v** (`--text "…" --lang es`): el alineador propio (`align_phones.mjs`) marca cada labial; los labios se cierran en ese momento (`--labial-close 0.85`). El motor lo hace solo con el texto de la escena.
5. **Suavizado temporal** (`--smooth 0.5`): primero se generan todas las bocas y después se promedian con sus vecinas (0.25/0.5/0.25) en el espacio latente. Jitter 0.066 → 0.046.
6. **Error corregido en la alineación de la referencia**: la imagen de referencia se desplazaba en sentido contrario y tomaba color y barba de otra zona (labios grises en una prueba). Ahora se alinea con la matriz correcta.
7. **Labios**: color igualado a los labios reales (solo croma, se conserva la luz del modelo) y nitidez ligera solo en los labios.

Probado y descartado o pendiente: `--hq` (decodificador VAE completo): un poco más nítido pero 2.3× más lento (3.8 s/cuadro); `--top tip` (recorte más cerca de la boca para abrirla más): implementado, falta medirlo.

## 3b. Resultados finales medidos (mismo audio que el original)
| | `rolando_neural2.mp4` (antes) | Rolando corregido | Axira antes (A) | Axira corregida |
|---|---|---|---|---|
| Temblor entre cuadros (real: 0.037) | 0.066 | **0.049** | 0.061 | 0.074* |
| Fuga del habla original (0 = nada) | −0.03 | −0.18 | 0.60 | **0.07** |
| p/b/m cerrados | 7/7 | 7/7 | — | 13/16 (81%) |
| Pausas con boca cerrada | 33% | 27%** | 13% | **51–76%** |
| Desfase boca–voz | 40 ms | 40 ms | 40 ms | **0 ms** |
| Apertura (real: 0.154) | 0.110 | 0.105 | 0.072 | 0.052 |
\* La cara de Axira mide ~170 px en un video de 480 px: parte del temblor medido es ruido de MediaPipe. \*\* En ese audio casi no hay pausas largas (comas cortas).
Videos de comparación (izquierda antes, derecha después, y la boca a media velocidad): `/tmp/ls/comparacion_rolando.mp4`, `/tmp/ls/comparacion_axira.mp4` (enviados al usuario; se regeneran con `compare_video.sh`).

Visto a ojo, cuadro por cuadro: la boca ya no "habla" el video original, se queda quieta en las pausas y los cierres no parpadean. **Todavía**: labios suaves (256 px), en frases rápidas el alineador encontró solo 2 de 8 p/b/m ("Mamá, papá: bebemos más café") y no todos cierran; en algunos cuadros se ve un borde tenue alrededor de la boca; la boca abre menos que una persona real.

## 4. Cómo repetirlo con Axira, Rolando u otro avatar
1. Video fuente autorizado, de frente o 3/4, 25 fps, cara ≥25% del cuadro, **idealmente 1–2 min: una parte hablando y otra en silencio/escuchando** (práctica de Tavus; da referencias de boca cerrada y más variedad de gestos). Con 5.6 s (Axira) los gestos se repiten.
2. `bash tools/avatar-neural/get_models.sh` (modelos abiertos; sin costo).
3. Registrar el personaje en `app/lib/video-engine/characters.mjs` con `neural: { video: "assets/characters/<id>/fuente.mp4", retouch: 0–1 }` y, si tiene voz propia autorizada, `clone: "assets/characters/<id>/voz.wav"`.
4. Probar: `python3 tools/avatar-neural/musetalk_cpu.py --video … --audio voz.wav --out prueba.mp4 --text "lo que dice"` y medir con `lipsync_metrics.py`.

## 5. Lo que sigue pendiente (honesto)
- **Nitidez de la boca**: el límite real es el modelo de 256 px. La alternativa con licencia Apache que trabaja a 512 px y sincroniza mejor es **LatentSync 1.6** (LSE-C 7.90 vs 6.53 de MuseTalk según el informe de MuseTalk), pero necesita GPU de ~18 GB y cambiar su alineación de InsightFace (no comercial) por MediaPipe. Requiere autorización de gasto (GPU por uso).
- **Apertura de la boca**: sigue siendo menor que la real (0.105 vs 0.154 en Rolando): la boca "habla con poca apertura".
- **Gestos**: cabeza y ojos repiten el video fuente; las plataformas modernas los generan desde el audio (VASA-1, HeyGen Avatar IV, Synthesia Express-2).
- **Licencia de los pesos de MuseTalk** (entrenados con HDTF): consulta legal antes de vender.
- **Voces de Puerto Rico**: Azure lista es-PR-KarinaNeural / es-PR-VictorNeural solo en catálogos de terceros (la página oficial estaba bloqueada); Amazon Polly no tiene es-PR. No se ha probado ningún acento.

## Fuentes principales
- MuseTalk: código y README https://github.com/TMElyralab/MuseTalk · informe técnico https://arxiv.org/abs/2410.10122
- LatentSync https://github.com/bytedance/LatentSync
- Synthesia Express-1/2: https://www.synthesia.io/post/expressive-avatars-powered-by-synthesias-new-express1-model-are-here · https://www.synthesia.io/post/express-2-is-synthesias-next-chapter-for-full-body-expressive-ai-avatars
- HeyGen Avatar IV: https://help.heygen.com/en/articles/11269603-heygen-avatar-iv-complete-guide · Avatar 6: https://www.heygen.com/research/avatar-6-model
- Tavus Phoenix y requisitos de video: https://tavus.io/model/phoenix · https://docs.tavus.io/sections/faces/phoenix-3-video-requirements
- sync.so modelos: https://sync.so/docs/models · VASA-1: https://arxiv.org/abs/2404.10667 · OmniHuman-1: https://arxiv.org/abs/2502.01061
- MediaPipe Face Landmarker: https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker
Notas completas con fecha de consulta: `research_notes/Sincronía labial y rostro natural/ingenieria_avatares.md` (copiado en `docs/video-engine/investigacion/`).

## v3.1 (3-dic-2026)
- Referencias de "boca cerrada" ahora exigen también **ancho normal de boca**: los labios redondeados (o/u) tienen poca apertura y se colaban como "cerrados" (Rolando escuchando con la boca en "u"). Se usan todos los cuadros del video fuente en caché como candidatos (antes solo los que se reproducían).
- El tono dentro de la zona de la boca se toma del cuadro de referencia cerrado (quitaba un anillo pálido alrededor de la boca al escuchar).
- Axira: de sus 142 cuadros **ninguno** tiene la boca cerrada y relajada a la vez; con su material actual (480×576, 5.6 s) no se puede llegar más lejos.
- Pendiente: el alineador no encontró las p/b/m en una pista con 6 s de silencio en medio (diálogo); hay que alinear cada turno por separado.
- **Escuchando** (silencios largos, p. ej. mientras habla el otro avatar): sobre toda la mitad baja de la cara se pone el **cuadro real con la boca cerrada** alineado a la pose actual (con la luz del momento), en vez de la boca generada; así no aparece el doble mentón del video fuente que estaba hablando. Probado en el diálogo Rolando–Axira.
