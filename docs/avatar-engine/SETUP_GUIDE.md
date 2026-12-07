# Instalación y uso

## Requisitos
CPU de 2+ núcleos, 8 GB de RAM, ~10 GB de disco; Python 3.11+, Node 20+, ffmpeg.

```bash
pip install --break-system-packages mediapipe opencv-python numpy torch librosa soundfile silero-vad
bash tools/avatar-neural/get_models.sh          # MuseTalk, TAESD, Whisper-tiny, MediaPipe
```
Silero VAD trae su modelo dentro del paquete (no descarga nada). Para leer audio se le pasa un tensor;
no hace falta torchaudio.

## Biblioteca de una persona (privada, fuera de git)
```
~/axiomai-studio/biblioteca/<personaje>/*.mp4
```
- 1–2 min hablando de frente, luz suave, 1080p+, la misma ropa y el mismo lugar que el video "cuerpo".
- Incluir: frases con muchas p/b/m, preguntas, sonrisas, cejas arriba, 30–60 s escuchando con la boca
  cerrada, miradas a los lados.
- Convertir a 25 fps sin audio: `ffmpeg -i original.mp4 -an -r 25 -c:v libx264 -crf 16 biblioteca.mp4`
- Declararla en `app/lib/video-engine/characters.mjs` → `neural.library`.

## Correr las capas a mano
```bash
python3 tools/avatar-neural/musetalk_cpu.py --video assets/characters/rolando/fuente.mp4 --audio voz.wav --out m.mp4 --retouch 1.0 --text "…"
python3 tools/avatar-neural/mouth_retrieval.py --driven m.mp4 --library assets/characters/rolando/fuente.mp4 \
        --library ~/axiomai-studio/biblioteca/rolando/2026-12-01_a.mp4 --library ~/axiomai-studio/biblioteca/rolando/2026-12-01_b.mp4 \
        --out r.mp4 --silence-switch 6 --text "…"
python3 tools/avatar-behavior/behavior.py --video r.mp4 --library ~/axiomai-studio/biblioteca/rolando/2026-12-01_a.mp4 --out b.mp4 --plan plan.json
python3 tools/video-scenes/composite.py b.mp4 fondo_oficina.png final.mp4
python3 tools/avatar-qa/audit.py final.mp4 --gate --json calidad.json   # código de salida 2 = no entregar
```
Desde la plataforma todo esto ocurre solo (`render-video.mjs` → `humanize()`).

## Recuperación
- Respaldo del código anterior: commit `4e106f1` (rama `feat/axira-avatar-engine`).
- Cada capa conserva el clip anterior si falla. Para apagar una capa: `neural.behavior: false` o quitar
  `neural.library`.
- Caché de puntos de la biblioteca: `~/.cache/axiomai-neural/lib_*.npy` (se puede borrar sin riesgo).
