# Currículo del prompt maestro ↔ lo que ya existe en el proyecto

Programa interno propuesto por el CEO (1,800 h humanas). No es una acreditación. Aquí se marca qué módulo ya tiene
una pieza de código o prueba en el proyecto ("evidencia de dominio") y cuál falta.

| Módulo | Evidencia en el proyecto | Estado |
|---|---|---|
| 1 Programación | CLIs con pruebas: `inspect_media.py`, `audit.py`, `offset_test.py`, `torso.py`, tests Node y Python | probado |
| 2 Matemáticas | rotaciones eje-ángulo y mezcla en `extend_motion.py`; regresión ridge en `calibrate_articulation.py` | implementado |
| 3 Deep learning | CS50 AI semanas 4–6 aplicadas (`LEARNING_LOG.md`); aún no se entrena una red propia | parcial |
| 4 Visión por computador | landmarks, flujo óptico, tracking de torso | probado |
| 5 Gráficos (cuaterniones, mallas) | — | pendiente (ruta 3-D de Axira Live) |
| 6 Audio y habla | VAD, alineador propio, `word_times.mjs`, `sentences.py`, música medida en dB | probado |
| 7 Anatomía/FACS | puntos de LivePortrait calibrados para ojos y cejas | parcial |
| 8 Animación facial | MuseTalk + bocas reales + compuerta; comparación con LatentSync preparada (GPU) | parcial, bloqueado por GPU |
| 9 Movimiento humano | conducta 2-D, grafo de movimiento; cuerpo real con Wan S2V preparado | bloqueado por GPU |
| 10 Humanos digitales | — | pendiente |
| 11 Imagen generativa | fondos SD 1.5 + LCM en CPU | parcial (fase P2) |
| 12 Video generativo | Wan TI2V/S2V investigados | bloqueado por GPU (fase P3) |
| 13 Dirección | storyboard por escenas en el Studio | implementado (base) |
| 14 Multimedia | motor ffmpeg/libass, música medida, inspector | probado |
| 15 Infraestructura | paquete de GPU con tope de tiempo; aún sin cola/worker | parcial |
| 16 Proyecto final | — | pendiente |
