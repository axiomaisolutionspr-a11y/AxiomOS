# Configuraciones que funcionaron

## Rolando, oficina (3-dic-2026) — compuerta 9/9
- Entrada: `fuente.mp4` (cuerpo), audio `bil_rolando.wav` (voz clonada OpenVoice V2, 14.0 s).
- MuseTalk 1.5: `--retouch 1.0 --ref-mode closed --blend v3 --pause-close 1.0 --labial-close 0.85 --smooth 0.5` + `--text`.
- Bocas reales: biblioteca = `fuente.mp4` + dos grabaciones del 1-dic (1368 cuadros), `--switch 0.03
  --silence-switch 6 --open-w 4 --pose-w 1.5 --topk 60 --max-shape-err 0.06` + `--text`.
  Resultado: 59 saltos en 351 cuadros, error de forma 0.031, 11 bocas distintas en silencios.
- Conducta: `--seed 7 --head 1.0 --blinks 14 --breath 1.0`; plan en `evidence/plan_conducta_rolando.json`.
- Escenario: `composite.py … fondo_oficina.png` (blur 7, push 0.04, match 0.3, wrap 0.35).
- Tiempos (2 núcleos): MuseTalk ~5 min, bocas reales ~4.5 min (2 min con caché), conducta ~1 min,
  escenario ~2 min.
- Versiones: MuseTalk 1.5, mediapipe 0.10.x, silero-vad 6.3, OpenCV 5.0.0, Python 3.13.

## Lo que NO funcionó (no repetir)
- Biblioteca de solo 12 s: correlación 0.26, p/b/m 0.68.
- Costo de salto ×15 en silencio sin prohibir "seguir reproduciendo": la boca hablaba en la pausa.
- Mezclar en píxeles dos bocas decodificadas (versión anterior): boca doble y borrosa.
