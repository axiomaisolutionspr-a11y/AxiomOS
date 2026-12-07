# Sincronía labial (3-dic-2026)

## Causas encontradas (comprobadas, no supuestas)
Auditoría de `rolando_oficina.mp4` con `tools/avatar-qa/audit.py` (JSON en `evidence/`):

1. **La boca se movía en los silencios.** Silero VAD confirma las pausas que encontró la auditoría externa
   (2.4–3.6, 6.2–7.2, 10.1–11.4 s). Dentro de ellas la boca estaba cerrada (apertura 0.007) pero la forma de
   los labios saltaba en cuadros sueltos (velocidad 0.12 vs. 0.077 de Rolando real en una pausa larga).
   Causa en el código: `musetalk_cpu.py` elegía la referencia con boca cerrada **por cuadro**
   (`ref_of[k]`, la más parecida en pose). Al cambiar la pose cambiaba de referencia, y en los silencios se
   pegaba una boca real distinta cada pocos cuadros.
2. **La mancha circular borrosa.** MuseTalk genera la mitad baja de la cara a 256 px; en un video
   1080×1920 eso se agranda ~1.6× y queda más suave que la piel real. Medido: nitidez del anillo de los
   labios / mejillas = 1.38 (persona real: 2.0); al hablar baja a 1.1. Borde visible: 0.121 (real: 0.05).
3. **Audio 145 ms más largo que el video.** `composite.py` usaba `-shortest` con el audio copiado; ffmpeg
   cortó los últimos 4 cuadros. No había desfase labial (desfase medido: 0 ms).

## Solución: MuseTalk decide la forma, la boca que se ve es real
`tools/avatar-neural/mouth_retrieval.py`, técnica pública de *Video Rewrite* (Bregler, Covell y Slaney,
SIGGRAPH 1997) y de *Synthesizing Obama* (Suwajanakorn, Seitz y Kemelmacher, SIGGRAPH 2017):

1. Puntos de MediaPipe de la boca de MuseTalk en cada cuadro, normalizados a la cara (ojos y nariz).
2. Descriptor: contorno exterior e interior de los labios, barbilla, distancia nariz-boca, **apertura
   ×4** y ancho ×2 (lo que el ojo nota primero).
3. Costo por cuadro contra cada cuadro real de la biblioteca + pose parecida (×1.5).
4. Reglas anatómicas: en p/b/m (alineador con `--text`) se penalizan bocas reales abiertas (×6); en
   silencios largos se penalizan bocas abiertas (×3) y labios redondeados tipo "u" (×4).
5. **Viterbi**: al hablar, seguir con el cuadro real siguiente cuesta 0 (movimiento real entre cuadros) y
   saltar cuesta 0.03; en silencio, **quedarse en el mismo cuadro** cuesta 0 y cualquier cambio cuesta ×6.
   Antes de esta regla el camino "reproducía" la grabación durante el silencio y la boca seguía hablando.
6. La mitad baja real elegida se alinea a la cabeza actual (similitud sobre ojos y nariz) y se mezcla con
   una máscara anatómica: contorno de la mandíbula + línea bajo la nariz. **La nariz nunca se toca.**
   Corrección de luz solo en frecuencias muy bajas (σ = 18 % del ancho de la cara).
7. Si la biblioteca no tiene bocas parecidas (`shape_err > 0.06`), se queda el resultado de MuseTalk.

## Resultado con el mismo audio
| | Antes | Después | Persona real |
|---|---|---|---|
| Nitidez boca/mejillas | 1.38 | **2.22** | 2.02 |
| Borde visible | 0.121 | **0.058** | 0.058 |
| Movimiento en pausas largas | 0.122 | **0.057** | 0.077 |
| Variación de apertura en pausas | 0.0066 | **0.0015** | 0.040 |
| Pausas con boca cerrada | 0.85 | **0.97** | — |
| p/b/m que cierran | 0.91 | 0.86 | — |
| Desfase boca-voz | 0 ms | 0 ms | — |
| Audio − video | 145 ms | **−15 ms** | −16 ms |

p/b/m bajó de 22/22·0.91 a 0.86: hay menos bocas reales cerradas en la biblioteca que posibilidades de
MuseTalk. Se arregla con más grabación (ver `KNOWN_ISSUES.md`).

## Fonética (español puertorriqueño e inglés)
- p, b, m: labios juntos (bilabial). En el español de PR la /b/ entre vocales es fricativa ([β]) y los
  labios casi se tocan; el alineador la marca igual como "L" y la regla exige cierre: correcto en la
  práctica para la vista.
- f, v: en español la "v" se pronuncia como "b" (bilabial), no labiodental; en inglés /f/ y /v/ son
  labiodentales (labio inferior contra dientes). El alineador ya separa la clase "F" por idioma.
- /s/ final aspirada o elidida en PR ("lo(h) amigo(h)"): menos dientes visibles; MuseTalk sigue el audio
  real, así que lo respeta.
- Coarticulación: la boca anticipa la siguiente vocal ~100 ms. La auditoría excluye 120 ms al borde de
  cada silencio para no castigar esa anticipación.

## Cómo repetirlo
Ver `SUCCESSFUL_CONFIGURATIONS.md` → "Rolando, oficina".
