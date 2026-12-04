# Voz natural AxiomAI (Axira en vivo)

Axira habla en español con una voz neural (Kokoro-82M, voz "Dora") que corre **dentro del navegador del usuario**, servida desde **nuestro propio sitio**. En tiempo de uso no depende de ningún proveedor ni CDN externo, y no tiene costo por minuto.

## Cómo funciona
```
respuesta → speakableText → toSpoken (números, precios, teléfonos) → frases
   → es-g2p.mjs (fonemas, código propio, sin GPL) → worker /voice/kokoro-worker.mjs (Kokoro, onnxruntime-web)
   → audio → audio-align.mjs (boca alineada al audio real) → Web Audio (reloj del audio)
```
- La siguiente frase se genera mientras suena la actual (habla continua). La primera frase se corta en la primera coma para empezar antes.
- Selección automática (`AutoVoice`): Azure solo si el servidor lo tuviera configurado (hoy no) → **voz natural** cuando ya cargó → voz del navegador (respaldo, y mientras la voz natural se descarga).
- Interrumpir detiene audio y boca juntos.

## Archivos servidos por nosotros (`public/voice/`)
| Archivo | Tamaño | Licencia |
|---|---|---|
| `kokoro/model.onnx.part00–05` (Kokoro-82M int8, partido en piezas ≤ 16 MB) | 92 MB | Apache 2.0 |
| `ort/ort-asyncify.wasm.part00–01`, `ort.webgpu.min.mjs`, `ort-wasm-simd-threaded.asyncify.mjs` (onnxruntime-web 1.31.1) | 29 MB | MIT |
| `kokoro/ef_dora.bin`, `af_heart.bin`, `vocab.json` | 1 MB | Apache 2.0 |
| `manifest.json` (tamaños + sha256; el worker verifica y guarda en caché) | — | — |

Regenerar: `KOKORO_DIR=… tools/avatar-voice/build_web_assets.sh` (no borra el worker).

## Cuándo se usa
- Computadoras con ≥ 4 núcleos y ≥ 4 GB de memoria: se descarga una vez (~120 MB) y queda guardada en el navegador.
- Teléfonos, “ahorro de datos” o conexión 2G: voz del navegador (para no gastar datos del cliente). Forzar en un equipo: `localStorage["axira-voice"] = "natural"` o `"browser"`.
- Inglés: voz del navegador por ahora (falta un convertidor de fonemas inglés propio).
- Con tarjeta gráfica (WebGPU) es mucho más rápida; sin ella usa el procesador.

## Medido (1 dic 2026, Chromium sin GPU, servidor de 2 núcleos)
- Carga del modelo: 4.3–5.3 s (desde caché local del servidor de pruebas).
- Generación con procesador, 1 hilo: 31.6 s de voz en 39.7 s (en equipos de escritorio normales y con WebGPU es más rápido).
- Prueba de punta a punta en `/prospectos/avatar`: voz `kokoro-ef_dora`, boca en movimiento sincronizada, 0 errores.

## Pendiente
- Medir en computadoras y navegadores reales de clientes (tiempo hasta la primera palabra).
- Convertidor de fonemas inglés propio para la voz natural en inglés.
- Versión para teléfonos (modelo más pequeño o generación en nuestro propio servidor).
