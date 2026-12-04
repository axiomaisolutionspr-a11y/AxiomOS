# Cambios

## 2026-12-03 (quinto ciclo) — respuesta a QA V6, motor compartido
- Compuerta con estados PASS / FAIL / NO_EVALUADO y modos `preview` / `comercial` (`audit.py --mode`,
  `--allow-unevaluated` con registro). Desfase de boca medido aparte de la duración A/V.
- `tools/avatar-qa/torso.py`: torso con Pose Landmarker y flujo de la zona relativo al fondo.
- `tools/video-engine/avatar_gate.mjs`: el renderizador ya no ignora al auditor (errores, timeout, JSON ausente);
  en comercial la salida no aprobada se renombra `_NO_APROBADO`.
- Pruebas: `tests/avatar-gate.test.mjs`, `tools/avatar-qa/test_gate.py`. Detalle: `QA_V6_RESPUESTA.md`.

## 2026-12-03 (cuarto ciclo)
- Axira: cuerpo tan largo como la voz, sin ida y vuelta (`tools/avatar-portrait/extend_motion.py`: grafo de
  movimiento sobre su propio movimiento de 5.3 s, saltos mezclados en 0.4 s, nunca se reproduce hacia atrás).
- Parpadeos dibujados con los puntos de ojos de LivePortrait (calibrados en Axira) y planificados en las pausas
  y cada 3.2–5.6 s; cejas que suben en las últimas palabras de cada pregunta (tiempos de palabra del alineador).
- `sentences.py` (+ pruebas): corte de oraciones ES/EN con abreviaturas, decimales y ¿…?; `word_times.mjs`.
- `audit.py`: detector de parpadeo relativo a los ojos de reposo de la persona (filtro adaptado, CS50 AI sem. 5).
- Plataforma: `neural.longBody` en Axira (se activa con `AXIOM_LONG_BODY=1`; ~9 s de CPU por cuadro, con caché).
- `get_models.sh` ahora baja TAESD (faltaba: la boca neuronal no arrancaba en una máquina nueva).
- `LEARNING_LOG.md`: CS50 AI semanas 5 y 6.

## 2026-12-03 (tercer ciclo)
- Axira v4 desde el video nuevo: cuerpo LivePortrait con la cabeza y la cara de la propia Axira y labios cerrados.
- `calibrate_articulation.py`: verdad de terreno de sincronía y calibración de apertura (regresión ridge + validación cruzada, CS50 AI semana 4).
- `liveportrait_cpu.py --template-only`; `tune_motion.py --eyes-from/--blink-at`; `mouth_retrieval.py --open-gain/--open-bias`;
  `audit.py --ref-json` (nitidez y borde juzgados contra la fuente del personaje).
- `LEARNING_LOG.md`: Harvard CS50 AI semanas 2 y 4.

## 2026-12-03 (segundo ciclo)
- Axira de frente: `tools/avatar-portrait/liveportrait_cpu.py` (LivePortrait en CPU sin InsightFace) y
  `tune_motion.py` (adaptar movimiento de otra persona: labios 0, solo parpadeos rápidos, expresión 45 %).
- `tools/avatar-qa/fix_av_offset.py`: corrige el desfase boca-voz medido; integrado en `humanize()`.
- `characters.mjs`: Axira usa `assets/characters/axira/frontal.mp4`; `neural.behavior` por personaje.
- Docs: `KNOWLEDGE_INDEX.md`, `LEARNING_LOG.md`, `FAILED_APPROACHES.md`, `PROJECT_STATE.md`.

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
