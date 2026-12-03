# Personaje Axira — material de origen (privado)
- `fuente.mp4`: 5.6 s del video autorizado de Axira (480×576) usado como cuerpo, cabeza, manos y expresiones reales; MuseTalk regenera solo de debajo de la nariz a la barbilla, así la nariz nunca se deforma.
- Probado el 2-dic-2026 con voz Kokoro en español (ef_dora) y en inglés (af_heart): 1.1–1.6 s por cuadro en 2 núcleos.
- `frontal_fuente.png` (3-dic-2026): cuadro de frente (giro 1°, boca cerrada) tomado del video de Axira publicado por AxiomAI Solutions y enviado por Rolando Oquendo para este uso.
- `frontal.mp4` (3-dic-2026): "video cuerpo" de 4 s generado con LivePortrait (MIT, sin InsightFace) a partir de `frontal_fuente.png`, movido por una grabación real ajustada (`tools/avatar-portrait/tune_motion.py --exp 0.45 --head 1.0 --eyes 1.8 --keep-blinks 1`). Es el que usa ahora la boca neuronal. `fuente.mp4` (de lado, 35°) queda como respaldo.
