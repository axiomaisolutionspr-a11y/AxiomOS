# Cambios

## 2026-12-03
- Auditoría automática `tools/avatar-qa/audit.py` (Silero VAD + MediaPipe): silencios, nitidez de la boca,
  borde, cabeza, parpadeo, mirada, expresión, hombros, duración audio/video; compuerta `--gate` calibrada
  con grabaciones reales.
- Bocas reales por recuperación `tools/avatar-neural/mouth_retrieval.py` (Video Rewrite): elimina la mancha
  borrosa y la articulación en silencios. Retrocede a MuseTalk si la biblioteca no alcanza.
- Capa de conducta `tools/avatar-behavior/behavior.py`: estados, parpadeos reales, asentimientos con
  intención, hombros y respiración.
- `composite.py`: el video dura lo mismo que el audio (antes perdía 4 cuadros, 145 ms).
- `render-video.mjs`: `humanize()` encadena las capas y guarda la auditoría; `characters.mjs`: `neural.library`.
- Documentación `docs/avatar-engine/`.

## Anteriores
Ver `docs/video-engine/SINCRONIA_LABIAL.md` (v3, v3.1, escucha) y `docs/video-engine/ESCENAS.md`.
