# AxiomAI Video Engine (núcleo de la plataforma de videos)

Motor propio para generar videos a partir de una **descripción por escenas** (JSON). Es la base de la plataforma de videos de AxiomAI: el editor, las plantillas y el escritor con IA producen esta descripción y el motor la convierte en MP4. Axira es solo un ejemplo de “presentador”; cualquier marca, negocio o avatar usa el mismo motor.

Sin servicios externos de video: ffmpeg (composición y codificación), Kokoro (voz, Apache 2.0), alineador propio (tiempos de cada palabra), motor de avatar propio (presentador), libass (textos y subtítulos), fuentes Poppins (OFL).

## Usar
```bash
pip install kokoro-onnx soundfile && tools/avatar-voice/get_models.sh
node tools/video-engine/render-video.mjs tools/video-engine/examples/promo-vertical.json salida/promo.mp4
```

## La descripción del video (resumen)
```json
{
  "format": "9:16",                      // 16:9 · 9:16 · 1:1 · 4:5
  "lang": "es",
  "brand": { "primary": "#2F6BFF", "secondary": "#070B1A", "accent": "#7FFFB0", "logo": "/images/logo.webp", "poweredBy": true },
  "voice": { "engine": "kokoro", "voice": "ef_dora" },
  "music": { "src": "/audio/fondo.mp3", "volume": 0.2, "duck": true },
  "captions": { "enabled": true, "style": "karaoke" },
  "scenes": [
    {
      "voiceover": "Lo que se dice en esta escena (define su duración).",
      "background": { "type": "image", "src": "/images/foto.jpg", "dim": 0.4 },   // color · gradient · image (Ken Burns) · video
      "layers": [
        { "type": "text", "style": "title", "text": "Título", "anim": "pop" },      // title · subtitle · lower-third · bullets · callout · cta
        { "type": "image", "src": "/images/producto.png", "x": 0.5, "y": 0.6, "w": 0.5 },
        { "type": "presenter", "avatar": "public/avatars/axira", "position": "right" }  // right · left · full · circle-br · circle-bl
      ],
      "transition": "slideup"                // fade · slideleft · slideup · circleopen · wipeleft · dissolve · none
    }
  ]
}
```
Validación con mensajes en español (`normalizeSpec`). Definición completa en `app/lib/video-engine/spec.mjs`.

## Qué hace el motor
1. Voz por escena (Kokoro) → duración de la escena = voz + margen.
2. Tiempos de cada palabra alineados al audio real → subtítulos karaoke con el texto original (“$9.99”, no “nueve dólares…”).
3. Fondo (color, degradado animado, foto con efecto Ken Burns, video en bucle), imágenes animadas, presentador (tarjeta lateral, pantalla completa o círculo).
4. Transiciones entre escenas (xfade) con cruce de audio.
5. Textos animados y subtítulos (ASS/libass), logo de la marca, sello “Powered by AxiomAI” al final.
6. Música con atenuación automática bajo la voz (sidechain) y volumen normalizado a −14 LUFS (estándar de YouTube, Instagram y TikTok).
7. MP4 H.264 + AAC 192 kbps, `faststart`.

## Medido (1 dic 2026, servidor de 2 núcleos, sin GPU)
| Ejemplo | Duración | Render | Notas |
|---|---|---|---|
| `promo-vertical.json` (3 escenas, sin presentador, música) | 17.8 s | 59 s | −14.7 LUFS, 1080×1920 |
| `presentador-horizontal.json` (2 escenas con presentador) | 11.4 s | 61 s | 1920×1080 |

Evidencia en `docs/video-engine/evidence/`. Pruebas: `node --test tests/video-engine.test.mjs`.

## Escritor de escenas
`app/lib/video-engine/storyboard.mjs`: guion → escenas sin IA (`planFromScript`: gancho, solución, viñetas, oferta, llamada a la acción) o con cualquier modelo de IA usando `STORYBOARD_SCHEMA` + `storyboardInstructions` (no inventa precios ni datos). `specFromStoryboard` arma el video con los colores de la marca. Ejemplo: `examples/taller-guion.txt` → `examples/taller-sin-ia.json` → `evidence/taller-vertical.mp4`.

## Gráficos de marca animados
Escenas sin foto llevan círculos suaves en los colores de la marca que se mueven lentamente y una línea de acento (ASS, sin costo). Se apagan con `"decor": false` en la escena.

## Investigación, arquitectura y hoja de ruta
[INVESTIGACION_PLATAFORMA.md](INVESTIGACION_PLATAFORMA.md): cómo se construyen InVideo, Steve AI, Google Vids, CapCut y Kapwing; motores y licencias (Remotion descartado por licencia de pago; Revideo/Mediabunny como opciones abiertas); modelos generativos con licencia limpia; arquitectura (Vercel + Neon como cerebro, cola, servidores de render propios, R2); costos a 10/100/1,000 clientes; riesgos y fases.


## Música medida contra la voz (3-dic-2026)
`tools/video-engine/music_level.mjs`: en cada render se mide la voz y la música (con el mismo "ducking" de la
mezcla) y la música queda **entre 20 y 25 dB bajo la voz mientras se habla** (WCAG 1.4.7; banda práctica 18–24 dB).
Antes el volumen era fijo (0.18) y nuestras 4 pistas difieren 16 dB entre sí. Con la misma voz de 16.6 s:

| Pista (nivel propio) | Antes: separación | Ahora |
|---|---|---|
| axiomai-ambient (−14.8 LUFS) | 26.1 dB | 22.0 dB |
| axiomai-future-drive (−15.2) | 26.0 dB | 22.0 dB |
| axiomai-presentacion-roger (−23.7) | 36.1 dB (casi no se oía) | 22.0 dB |
| game-on-dopestuff (−7.3) | 20.3 dB (al límite) | 22.0 dB |

Render real de `examples/promo-vertical.json` con la pista más fuerte: 22.8 dB, 2 rondas. El reporte del render
trae `music` con los números. Nivel medido en RMS por cuadros de 20 ms (sin ponderación K).

## Compuerta del avatar en el render
Ver `docs/avatar-engine/QA_V6_RESPUESTA.md`: `AXIOM_QA_MODE=comercial` bloquea la exportación aprobada si una
escena con avatar no pasa todo lo requerido.

## Zonas seguras medidas sobre el texto real (3-dic-2026)
`tools/video-engine/safe_zone.mjs`: el texto (el mismo guion ASS que se quema en el video, sin las decoraciones del
fondo) se dibuja con libass sobre negro a 4 cuadros por segundo y se busca texto dentro de las zonas que tapa cada app.
Cada render trae `safeZone` en su reporte y un aviso por zona invadida.

| Destino | Zonas (en 1080×1920) | Fuente |
|---|---|---|
| tiktok | arriba 240, abajo 660, lados 120, columna de botones 180 px de ancho que sube 1080 px | P (ManyPixels, plantilla In-Feed) |
| tiktok-ad | igual, abajo 1014 (pie de anuncio de 4 líneas) | P |
| reels | arriba 14 %, abajo 35 %, lados 6 % | P (Billo, anuncios de Meta) |
| shorts, whatsapp | unión de TikTok y Reels (sin fuente primaria) | C |
| youtube, web | 5 % por lado (SMPTE por verificar) | C |

Primer hallazgo y arreglo: en vertical, el panel de las viñetas empezaba a 60 px del borde (dentro de los 120 px de
TikTok). Se movió a 120 px; el ejemplo `promo-vertical` queda limpio para TikTok, Reels y Shorts. Para **anuncio de
TikTok** el teléfono y la última viñeta caen en la zona del pie (906 px hacia abajo): el aviso sale en el reporte;
la solución es un "modo destino" que suba el contenido en anuncios (siguiente tarea). Imagen:
`evidence/zonas_seguras_tiktok_anuncio.png`. Pruebas: `tests/safe-zone.test.mjs` (4).
