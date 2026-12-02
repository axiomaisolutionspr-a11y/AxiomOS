# Historial


## v2.8 — Calidad visual: zonas seguras, subtítulos de redes y sonido (1-dic-2026)
- Rejilla vertical 9:16 dentro de las zonas seguras de TikTok/Reels (arriba 288, abajo 672, lados 120/160 px): subtítulos a 0.58h, llamada a la acción 0.47h, logo y sello "Powered by" dentro del área visible.
- Subtítulos en mayúsculas con la palabra hablada en el color de acento + pop.
- Movimiento con desaceleración al entrar y aceleración al salir; títulos cinéticos palabra por palabra.
- Efectos de sonido propios (whoosh, pop, riser) y desenfoque automático de fondos detrás de listas.
- Nuevo documento `docs/video-engine/LO_QUE_FUNCIONO.md` con todo lo probado.

## v2.7 — 1 dic 2026 (Preview)
- **Axira en vivo habla con la voz natural AxiomAI** (Kokoro "Dora") en el navegador, desde archivos servidos por nuestro sitio (`public/voice/`), sin proveedores externos. Boca alineada al audio real. Respaldo automático a la voz del navegador. Ver VOZ_NATURAL.md.
- Laboratorio: muestra el estado de la voz natural.

## v2.6 — 1 dic 2026 (Preview)
- `es-g2p.mjs`: español → fonemas para la voz Kokoro, código propio sin GPL, seseo y yeísmo; 97.7 % de coincidencia con los fonemas de entrenamiento. Permite la voz española de Kokoro en el navegador (kokoro-js solo trae inglés). Probado con onnxruntime-web (WASM): 31.6 s de voz en 39.7 s con 1 hilo.
- Investigación completa (ElevenLabs, Steve AI, modelos abiertos de voz y avatar, costos, leyes de PR/EE. UU./UE, plan por fases): `INVESTIGACION_VOZ_VIDEO.md`.

## v2.5 — 1 dic 2026 (Preview)
- Voz natural gratis en el generador de videos: `--tts kokoro` (Kokoro-82M, Apache 2.0, CPU). `tools/avatar-voice/kokoro_tts.py` y `get_models.sh` (el modelo de ~120 MB se descarga, no se guarda en el repo).
- Investigación y plan de herramienta propia estilo ElevenLabs / Google Vids: `STUDIO_PLAN.md`.

## v2.4 — 1 dic 2026
- Arreglado: los dientes se veían "a través" de los labios (doble exposición al mezclar fotos de formas distintas). Ahora solo se mezclan las 2 formas más fuertes y la mezcla se afila (w⁴), así los instantes intermedios duran muy poco.
- La foto de la "i" era una sonrisa con dientes; se reemplazó por la boca estrecha de la "s". Apertura máxima por defecto 0.7 y el exceso de la "a" pasa a semiabierta en vez de a la "e". Evidencia: `evidence/mouth_after_v23.jpg`.

## v2.3 — 1 dic 2026 (rama `feat/axira-avatar-engine`, Preview)
- **Reloj del audio**: `audio-align.mjs` alinea el guion con el audio real (Viterbi segmental, sin modelos ni servidor) y `audio-voice.ts` reproduce con `AudioContext.currentTime` menos la latencia de salida. Mediana 21 ms por palabra (antes 176–281 ms), sin deriva en 142 s, boca en reposo en los silencios.
- **Forma hablada** (`spoken.mjs`): precios, teléfonos, piezas, porcentajes, decimales, miles y siglas en ES/EN, con mapa al texto original.
- **Léxico inglés** (`en-lexicon.mjs`): ~250 palabras comunes; “hello” ahora termina redondeado (prueba actualizada).
- **AxiomAI Avatar Studio → Audio real**: importar audio + guion, comparación lado a lado, revisión 0.5×/0.25×, exportar video.
- **Generador de videos** `tools/avatar-video/render.mjs`: MP4 1920×1080 y 1080×1920, sello “Powered by AxiomAI”, subtítulos con el texto original (quemados en vertical). `compare.mjs` para antes/después.
- **Banco de pruebas** `tools/avatar-align/` con verdad de terreno (espeak-ng, solo QA) y conjunto de validación.
- Copia funcional del avatar original v1 en `tools/avatar-video/legacy-v1-face/` (respaldo y comparaciones).
- Nada cambia en Axira en vivo con la voz del navegador (sigue el reloj estimado de v2 como respaldo).

## v2.2 — 1 dic 2026
- La boca espera la primera palabra real en voces que avisan palabras (el navegador anuncia el inicio ~250 ms antes del sonido). Primera palabra: +250 ms → −1 ms en la prueba.
- La boca deja de moverse a los 260 ms si la voz termina antes de lo previsto.

## v2.1 — 1 dic 2026
- Voz precisa opcional con Azure Speech (plan gratis F0): visemas con el reloj real del audio; si no hay llave o falla, vuelve sola a la voz del navegador. Ruta `/api/avatar/speech-token` (la llave nunca sale del servidor). Ver AZURE_SETUP.md.

## v2.0 — 1 dic 2026 (rama `feat/axira-avatar-engine`, en Preview)
- Motor modular nuevo: `app/lib/avatar-engine/*` + `AvatarCanvas`. Reemplaza `AxiraFace.tsx` y `axira-visemes.mjs`.
- Avatar reconstruido con alineación ORB + RANSAC sobre ojos y nariz; el parche cubre solo labios y mandíbula, así que la nariz ya no se deforma (medido: 0 píxeles cambiados).
- Fonética con coarticulación (keyframes en vocales y M/B/P, F, S) y mezcla ponderada con suavizado al abrir y cerrar.
- “A” tomada de un cuadro de habla normal (antes venía de una risa) y tope `maxOpen`.
- Reloj de sincronía con salto por palabra, velocidad aprendida por voz y frases cortas.
- Movimiento sutil de cabeza independiente del audio. Modo de foto fija si algo falla. Calidad reducida en equipos de 2 núcleos o menos.
- Panel de calibración interno `/prospectos/avatar`.
- Pruebas: `tests/avatar-phonetics.test.mjs` y QA en `tools/avatar-qa/`.
- Retirados: `public/axira/face/*` (imágenes con la máscara que tocaba la nariz) y los modelos LBF no comerciales.

## v1 — PR #146 (commit abbbfc1)
Primer motor de visemas por letra.

## Cómo revertir
- **Solo v2.3 (antes de publicar):** `git revert` del commit de v2.3 en la rama `feat/axira-avatar-engine` (son aditivos: archivos nuevos + panel + 2 líneas en `phonetics.mjs` y `AvatarCanvas.tsx`). v2.2 queda igual.
- **Antes de publicar:** basta con no aprobar el PR; producción sigue en v1.
- **Después de publicar:** revertir el commit del merge de este PR (`git revert <merge>`) y publicar. Eso devuelve `AxiraFace.tsx`, `axira-visemes.mjs` y `public/axira/face`. También se puede usar el rollback de Vercel al despliegue anterior, con autorización del dueño.
