# Historial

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
- **Antes de publicar:** basta con no aprobar el PR; producción sigue en v1.
- **Después de publicar:** revertir el commit del merge de este PR (`git revert <merge>`) y publicar. Eso devuelve `AxiraFace.tsx`, `axira-visemes.mjs` y `public/axira/face`. También se puede usar el rollback de Vercel al despliegue anterior, con autorización del dueño.
