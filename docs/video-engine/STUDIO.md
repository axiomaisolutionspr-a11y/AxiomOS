# AxiomAI Video Studio (QA) — cómo se usa y cómo está hecho

## Qué hace hoy (comprobado el 2-dic-2026 con un navegador real)
1. Escribir una idea o pegar un libreto.
2. Escoger idioma, destino (TikTok, Reels, Shorts, WhatsApp, YouTube, web), formato, voz, personaje que habla, colores, subtítulos sí/no, texto en pantalla sí/no, sello "Powered by", logo (se usa sin alterarlo) y música propia.
3. "Crear escenas": divide el texto en escenas de ≤10 s (escritor básico; el escritor con IA queda listo y se activa con una clave de API).
4. Editar cada escena: narración, texto en pantalla (título, viñetas, destacado, llamada a la acción o nada), fondo (degradado, color, imagen o video propio), duración mínima, persona que habla; subir/bajar, duplicar, borrar, añadir.
5. Vista previa de la composición (con la zona segura de TikTok/Reels) y **voz real de cada escena** (botón ▶ Voz).
6. Calidad 0–100 con avisos (gancho, duración, lectura, destino, sello…).
7. "Generar video": cola con progreso, errores claros y **Reintentar**; si el servidor se reinicia, el trabajo queda "interrumpido" (no se pierde).
8. Ver el video y **Descargar MP4**. Lista de videos recientes.

Prueba de punta a punta: `tests/video-studio.test.mjs` (API) + prueba con Chrome sin pantalla (idea → editar escena 2 a viñetas → escuchar voz → generar 14 s → descargar). Evidencia: `docs/video-engine/evidence/studio-*.png`.

## Pendiente (la interfaz lo muestra como pendiente; nada finge funcionar)
- **Escritor con IA**: falta `ANTHROPIC_API_KEY` en el servidor (configurarla como variable de entorno del servidor, nunca en el chat ni en el código).
- **Fondos generados por IA** (Wan 2.2): falta el servidor GPU (`AXIOM_GPU_WORKER`), requiere autorización de gasto.
- Boca neuronal: funciona en CPU pero es lenta (≈2.6 s por cuadro → ~4 min por escena de 10 s en 2 núcleos).
- Publicarlo dentro del CRM (Vercel no puede renderizar video: el estudio debe vivir en un servidor propio; el CRM lo enlazará).

## Cómo arrancarlo
```bash
bash tools/avatar-voice/get_models.sh       # voz Kokoro (una vez)
bash tools/avatar-neural/get_models.sh      # opcional: voz clonada + boca neuronal
node tools/video-studio/server.mjs          # http://localhost:4317
# variables opcionales: PORT, VIDEO_STUDIO_DATA (por defecto ~/axiomai-studio), ANTHROPIC_API_KEY, AXIOM_GPU_WORKER
```

## Arquitectura (modular, se puede cambiar de proveedor sin rehacer)
```
navegador (tools/video-studio/public/index.html)
   └─ API (tools/video-studio/server.mjs, Node sin dependencias)
        ├─ escritor: storyboard.mjs (básico) | Claude API (si hay clave)
        ├─ calidad: quality.mjs
        ├─ voz: Kokoro (kokoro_tts.py) → OpenVoice (clone_voice.py) si el personaje tiene voz propia
        ├─ cola de trabajos (uno a la vez, JSON en disco, reintento)
        └─ motor: render-video.mjs → ffmpeg + libass
              ├─ persona hablando: MuseTalk CPU (musetalk_cpu.py) | avatar de fotos | servidor GPU
              └─ fondo generado: servidor GPU | imagen con movimiento | degradado
```
Archivos subidos y videos: `VIDEO_STUDIO_DATA/uploads` y `VIDEO_STUDIO_DATA/jobs`.
