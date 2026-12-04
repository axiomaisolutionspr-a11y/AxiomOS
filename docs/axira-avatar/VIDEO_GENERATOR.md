# Generador de videos (Modalidad B)

Produce videos de Axira (o cualquier avatar) hablando con la boca sincronizada al audio real, para publicidad, tutoriales, demostraciones y redes sociales.

## Opción 1 — Desde el panel (sin instalar nada)
1. Entrar a `/prospectos/avatar` (PIN del CRM) → sección **Audio real**.
2. Subir el audio (MP3, WAV, M4A) y pegar el **guion exacto** (opcional, recomendado).
3. **Alinear** → muestra cuántas palabras ubicó y en cuánto tiempo.
4. **Reproducir** para revisar. “Comparar con el método anterior” pone lado a lado el reloj estimado y el nuevo. “Revisión 0.5× / 0.25×” para mirar en cámara lenta.
5. **Exportar video**: graba el avatar con el mismo audio en el navegador (MP4 H.264 en Chrome de escritorio; WebM o VP9 en otros). Resolución del avatar (480×576).

## Opción 2 — Generador profesional (MP4 1080p horizontal y vertical)
Requiere Node 20+ y ffmpeg (una computadora de la oficina o un servidor; no corre en Vercel).
```bash
node tools/avatar-video/render.mjs --audio locucion.mp3 --script guion.txt --lang es --format both --out salida/promo
```
Genera:
- `promo_horizontal.mp4` — 1920×1080, fondo difuminado, sello “Powered by AxiomAI”, subtítulos seleccionables.
- `promo_vertical.mp4` — 1080×1920 (Reels, TikTok, Shorts), subtítulos quemados debajo de la cara (se ve sin sonido), sello.
- `promo.srt` — subtítulos con el texto original (“$9.99”, “PN-4521A”) en los tiempos reales.
- `promo.json` — tiempos de cada palabra y datos de la alineación.

**Sin locución propia (voz natural gratis):** `--tts kokoro` genera la voz con Kokoro-82M (Apache 2.0) a partir del guion.
```bash
pip install kokoro-onnx soundfile && tools/avatar-voice/get_models.sh
node tools/avatar-video/render.mjs --tts kokoro --script guion.txt --lang es --format both --out salida/promo   # voz ef_dora
```
Voces: español `ef_dora` (femenina), `em_alex`, `em_santa`; inglés `af_heart`, `af_bella`… (`--voice`, `--speed`). 30 s de voz ≈ 40 s de CPU.

Opciones: `--format horizontal|vertical|both`, `--lang es|en`, `--fps 30`, `--head 0..1` (movimiento de cabeza), `--no-logo`, `--no-subs`, `--start S --dur S` (previsualizar un tramo), `--avatar public/avatars/<id>` (otro avatar).

**Corregir un segmento:** cortar el audio en tramos (por ejemplo con ffmpeg), generar cada tramo con su guion y unirlos; o ajustar el guion del tramo y volver a generar solo ese tramo con `--start/--dur` para revisarlo.

**Varios avatares conversando:** generar cada personaje con su propio audio y guion (cada uno con su sincronía) y unirlos con ffmpeg (lado a lado `hstack` o por turnos `concat`). `compare.mjs` es un ejemplo de composición lado a lado.

Velocidad medida: 35.6 s de audio → 58 s de render en 2 núcleos (ambos formatos), alineación 0.3 s.

## Antes y después
```bash
node tools/avatar-video/compare.mjs --audio voz.wav --script "…" --lang es --out salida/comparacion
```
Tres paneles con el mismo audio: v1 (producción), v2 reloj estimado, v2.3 reloj del audio; más una copia a 0.25×. Ejemplos en `evidence/v2.3/`.

## Limitaciones honestas
- **Resolución:** la foto de Axira es 480×576. El video sale en 1080p pero la cara se ve suave porque se amplía. Para 1080p nítido hace falta construir el avatar desde un video de Axira de mayor resolución (ver FACIAL_LANDMARKS.md).
- **Parpadeo:** el video fuente no tiene parpadeos; no se animan los ojos (limitación conocida de v2).
- **Voz:** usa la locución que se le entregue o Kokoro (`--tts kokoro`). La voz espeak (robótica) es solo para medir sincronía.
- **Material:** el avatar Axira salió de 5.6 s de video; el movimiento tiene un techo bajo hasta tener 2–3 min de material o un modelo generativo en GPU (STUDIO_PLAN.md).
