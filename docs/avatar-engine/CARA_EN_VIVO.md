# Axira en vivo: cara de videollamada con bocas reales (9-dic-2026, rama QA)

## Qué hace
- La base es la foto de reposo de v7 (`public/axira/live/v7/reposo.jpg`), que tiene los labios cerrados de verdad.
- En cada cuadro (25 por segundo) se pinta encima una **boca real** del video v7. Viene de la biblioteca `atlas.jpg`: 100 bocas del saludo más la boca cerrada de la foto.
- **m, b, p (y la v, que en español suena como b):** los labios se cierran unos 80 ms con la boca cerrada de la **foto**, centrados en el sonido (lección del chat de los Reyes Magos).
- **Silencios:** la boca descansa (reposo).
- **Parpadeo:** se usan sus párpados reales (cuadros 35 y 13 del saludo). Medio, cerrado y medio en ~170 ms, cada 2.5–6 s, a veces doble.
- **Cabeza:** se balancea y respira. Asiente un poco al hablar y, **mientras escucha**, asiente cada 2–4 s con la cabeza un poco inclinada.
- **Saludo:** sigue siendo el video v7 con su voz aprobada.

## Cómo escoge la boca (`app/lib/axira-live-face.mjs`, el mismo código en el navegador y en Node)
1. `analyzeAudio`: energía y **periodicidad** (tono de voz) cada 10 ms. La periodicidad separa la voz de la respiración.
2. `speechSegments`: tramos con voz.
3. `planFromAudio`:
   - Los sonidos del texto (`axira-visemes.mjs`, duraciones medidas en su dicción) se reparten sobre los tramos con voz.
   - Las comas y puntos se emparejan con los silencios (DTW).
   - Dentro de cada tramo, las vocales se emparejan con los centros de sílaba (`syllablePeaks`).
   - Ningún sonido cruza un silencio.
4. `targetsFromPlan`: forma deseada por cuadro, con coarticulación (±2 cuadros) y cierre obligatorio en m/b/p.
5. `pickMouths`: Viterbi sobre la biblioteca. Busca la boca real más parecida y prefiere el **cuadro siguiente del video**, para que el movimiento sea el de ella.

El cálculo tarda unos 100 ms para 13 s de voz.

Con la voz del navegador no hay audio que analizar. En ese caso la boca sigue el texto y salta a cada palabra que el navegador anuncia.

## Biblioteca (`tools/avatar-live/`)
```bash
python3 tools/avatar-live/align.py saludo16.wav saludo_align.json --text "Hola, soy Axira…"   # letras con tiempo (wav2vec2 es, CTC)
python3 tools/avatar-live/landmarks.py lm.npy fr/*.png && python3 tools/avatar-live/landmarks.py lm_rest.npy reposo.jpg
python3 tools/avatar-live/build_library.py fr lm.npy lm_bs.npy saludo_align.json reposo.jpg lm_rest.npy public/axira/live/v7
```
- **Alineación:** cada cuadro se alinea a la foto con los puntos que no se mueven (ojos, nariz).
- **Recorte:** solo boca y centro de la barbilla. Las orillas de la mandíbula y el pelo salen de la foto.
- **Color:** se ajusta a la piel de la foto en baja frecuencia, sin contar los labios (equivalente a `beard_composite.py`).
- **Descartes:** cuadros girados más de 5°, con escala fuera de 0.92–1.09, o cuya orilla no coincide con la foto (25 % peor).
- **Máscaras:** PNG con canal alfa, porque el navegador usa `destination-in`.

## Verificación fonética (`tools/avatar-live/check_phonetic.py`)
Prueba con 12.8 s de su voz real (sesión 3, frases que no están en v7), con la selección calculada solo desde audio y texto, como en la web. La verdad de terreno es la alineación forzada por letra.

| Medida | Resultado |
|---|---|
| m/b/p/v que cierran los labios | **17 de 19** |
| Desfase de las m/b/p planeadas contra las reales | casi todas dentro de ±60 ms |
| Boca abierta en pausas reales | 30 % (el video real de v7: 100 %, porque descansa sonriendo con los labios separados) |
| Correlación apertura–voz | 0.22 (el video real: 0.40) |

Pendiente:
- Pausas cortas con respiración fuerte (~240 ms) todavía no siempre se detectan.
- Hay pocas bocas de **u** y ninguna de **f** en el saludo: se aproximan con o y con los labios casi cerrados.
- Una biblioteca más larga (1–2 min de Axira hablando de frente) mejoraría todo.

## Voz
- `/api/axira/voz` ya acepta `AXIRA_TTS=telnyx` con `AXIRA_TTS_VOICE=<id de la voz clonada>` y `TELNYX_API_KEY`. **Está apagado.**
- Mientras esté apagado, la web usa la voz del navegador.

## Volver atrás
- En `AxiraLive.tsx`, poner `AXIRA_LIVE_FACE = false`: vuelve al video v7 en bucle.
- Página de prueba (solo Preview): `/qa/axira-cara`.
