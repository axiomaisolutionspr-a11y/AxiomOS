# Continuidad — motor de avatares, ciclo 1 → ciclo 2

Estado al 5-dic-2026. Rama `feat/axira-avatar-engine` del repo `axiomos`, carpeta `render/`.

## Qué está hecho (verificado aquí, sin GPU)

- Auditoría QA (`qa/audit.py`), alineación fonética y cierre bilabial (`qa/phonemes.py`), plan de re-render y
  empalme (`qa/segments.py`). 21 pruebas pasan.
- Diagnóstico de `Axira_720p_voz_PR.mp4` (v0) — resultados en el informe del ciclo 1.
- Corrección de audio aplicada a v0 → `Axira_v1_voz_48k.mp4` (misma imagen, voz original a 48 kHz).
- Motor actualizado para el próximo render: prompt de expresión en reposo, prompt negativo (verificado contra el
  código real de Wan2.2 commit 1ea34ff), interpolación 16→25 fps, voz de entrega a 48 kHz, QA automático en la caja.

## Qué NO está probado todavía (necesita GPU)

1. Que el prompt nuevo + prompt negativo quiten la sonrisa abierta en las pausas (causa raíz: Wan2.2-S2V).
2. LatentSync sobre video interpolado (antes recibía cuadros repetidos).
3. El QA dentro de la caja (venv_qa con Silero/torch CPU) — corre aquí con Python 3.13 / MediaPipe 0.10.32;
   en la caja será Python 3.10 / MediaPipe 0.10.21.
4. Re-render por segmentos (el empalme está probado; falta correr LatentSync solo en una ventana).

## Siguiente ciclo (orden sugerido)

1. Render `axira-720p-voz-pr-002` (ya empaquetado en `/home/claude/jobs/axira-720p-voz-pr-002`), ~$3, ~2.5 h.
   Comparar con v0 usando `qa/audit.py` + `qa/phonemes.py` (A/B: sonrisa en pausas, apertura habla/silencio,
   cierres bilabiales, repetidos, SyncNet).
2. Si la sonrisa en pausas sigue: probar InfiniteTalk (Apache-2.0) y LongCat-Video-Avatar 1.5 (MIT) con la misma
   foto y voz — ambos animan cara, cabeza y cuerpo con el audio y generan a 25 fps.
3. Corrección local de pausas: re-render de solo las ventanas de `segments.py plan` con LatentSync, o
   retargeting de labios con LivePortrait (MIT, pero usar detector MediaPipe: los modelos InsightFace no son
   para uso comercial).
4. Recalibrar umbrales con 5–10 videos y revisión humana.

## Reglas del proyecto que siguen vigentes

- Máquinas rentadas: copiar todo a Drive y destruirlas al terminar. Versiones en la computadora y en Drive: nunca
  se borran.
- Ningún gasto sin autorización explícita (máquina y precio).
- No tocar producción, credenciales, teléfonos ni conexiones de AxiomAI.
