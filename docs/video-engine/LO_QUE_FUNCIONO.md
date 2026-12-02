# AxiomAI Video Engine — Lo que funcionó (guardar y reutilizar)

Registro de decisiones probadas con resultados medidos. Antes de cambiar algo de esta lista, probar que lo nuevo es mejor con el mismo método (cuadros + medición). Fecha: 1-dic-2026, rama `feat/axira-avatar-engine` (QA).

## 1. Voz
- **Kokoro-82M (Apache 2.0)** con nuestro propio G2P en español (seseo/yeísmo, sin espeak GPL). El usuario la calificó como +78% frente a la voz anterior. Voces: `ef_dora` (español), `af_heart` (inglés).
- En el navegador: **onnxruntime-web 1.31.1, build asyncify**, en un worker, modelo partido en piezas ≤16 MB con sha256 y Cache API. WebGPU solo si `requestAdapter()` devuelve adaptador; si no, WASM.
- En el servidor: `kokoro-onnx` en Python. Modelos en `~/.cache/axiomai-kokoro` (se bajan con `tools/avatar-voice/get_models.sh`; si el entorno es nuevo hay que correrlo).
- `toSpoken()` antes de sintetizar: teléfonos dígito a dígito, precios, %, siglas (deletreadas salvo las que se dicen como palabra).

## 2. Sincronía de labios y subtítulos
- **Alineación forzada propia** (Viterbi segmentado por islas de habla) sobre el audio real: mediana ≈21 ms de error, por debajo de la meta de 50 ms.
- Reloj: siempre `AudioContext.currentTime − outputLatency`, nunca timers.
- Las palabras de los subtítulos salen de la alineación, pero se muestran con el **texto original** (no el hablado), para que "$39.99" no aparezca como "treinta y nueve…".

## 3. Motor de video (JSON → ffmpeg + libass)
- Especificación JSON por escenas → clips `.mkv` por escena → `xfade`/`acrossfade` → pase final con subtítulos ASS, logo, sello y audio. Sin Remotion (licencia de pago para empresas).
- Fuente Poppins (OFL) cargada con `fontsdir`; efectos de sonido **propios** generados con ffmpeg (`tools/video-engine/sfx/`).
- Audio final: música atenuada con `sidechaincompress` bajo la voz, `loudnorm I=-14` (medido −14.7 LUFS).

## 4. Movimiento (reglas que mejoraron la calidad)
- Entradas con desaceleración (ASS `\t` accel 0.45, 380 ms), salidas con aceleración (accel 2.2, 220 ms) — equivale a la regla de Material Design: *decelerate al entrar, accelerate al salir*.
- Entradas de desenfoque a nítido + escala 92→100%.
- Títulos cinéticos: palabra por palabra, 80 ms entre palabras.
- Pop corto (escala 104–116%) en precio, llamada a la acción y palabra hablada.
- Efectos de sonido en las transiciones (whoosh), al aparecer títulos/llamadas (pop) y subida antes de la llamada final (riser), a volumen bajo (0.18–0.32).

- **Deslizamientos con easing de verdad:** `\move` de libass es lineal. Truco medido: rotar el texto alrededor de un origen lejano (`\org` a 100 000 px) con `\t(0,380,0.45,\frz0)`; el texto se desplaza casi en línea recta y la rotación (≤0.06°) no se ve. Escalas y opacidad no se afectan.

## 5. Zonas seguras 9:16 (1080×1920) — probado en cuadros
Fuentes: plantilla oficial de TikTok medida (arriba 240, abajo 660, lados 120 px, columna de iconos de 180 px a la derecha) y Meta Reels (dejar libre el 35% inferior). Regla combinada que usamos: **arriba 288, abajo 672, izquierda 120, derecha 160 px**.
- Rejilla vertical: títulos `top` a 0.25h, contenido 0.29–0.54h, llamada a la acción 0.47h, **subtítulos 0.58h**, sello "Powered by" justo encima de la franja inferior (h − 672 − alto − 8).
- Logo vertical en (130, 290), dentro de la zona segura.
- Comprobación: generar hoja de cuadros con líneas guía rojas (ver `evidence/taller-vertical-zonas-seguras.png`) y confirmar que nada cruza las líneas ni se pisa.

- **Música 20 dB bajo la voz (medido):** voz Kokoro −24 LUFS; música con `volume ≤0.18` y `sidechaincompress threshold=0.006 ratio=20 attack=15 release=350` queda en −44.5 LUFS mientras se habla (antes solo 9 dB de diferencia).

## 6. Subtítulos estilo redes (CapCut/Hormozi)
- 3 palabras por grupo en vertical, 4 en horizontal; en vertical en MAYÚSCULAS.
- Palabra hablada en el color de acento de la marca + pequeño pop; contorno oscuro para contraste en cualquier fondo. (El recuadro de color detrás de la palabra se descartó: tapaba letras y competía con la llamada a la acción.)
- Tamaño 70 px, contorno 6, sombra 3.

## 7. Legibilidad
- Panel oscuro detrás de listas: opacidad ≈84% (antes 69% no bastaba sobre fondos con interfaz).
- Fondo de foto o video detrás de listas o subtítulos largos: **desenfoque automático** (gblur 14) además del oscurecido. Se apaga con `background.blur: 0`.
- Viñetas largas: corte de línea real (`\N`) con sangría de espacios duros (`\h`), nunca una "\" visible.

## 7b. Control de calidad automático (`app/lib/video-engine/quality.mjs`)
- Destinos (`destination`): tiktok-ad (21–34 s), tiktok, reels, shorts, whatsapp, youtube, web; fija el formato.
- Revisa antes y después del render: gancho en <3 s, escenas de 10 s o menos, títulos ≤7 palabras, ≤5 viñetas, tiempo de lectura, ritmo de voz, subtítulos en vertical, llamada a la acción final y sello "Powered by". Da una nota 0–100.
- El escritor parte el guion en escenas de ≤24 palabras (≈10 s), como Google Vids.

## 7c. Avatar desde un video del celular (gratis, sin GPU) — `tools/avatar-builder/auto_avatar.py`
- La persona graba ~20 s de frente hablando natural (autorización escrita obligatoria). En 30 s el programa: detecta la cara (Haar de OpenCV), recorta, alinea cada cuadro con los ojos/cejas/nariz (ORB + RANSAC), mide la boca (apertura, dientes, ancho) y escoge solo las formas mbp, a, e, s, o, u, half. Probado: elección correcta en el primer intento; 568 de 667 cuadros bien alineados en la segunda toma.
- `rest` = la foto base (un segundo cuadro "cerrado" salía con los labios metidos).
- Para pantalla completa vertical usar `--size 720x1280`: la cara queda sin estirar; el motor sube la imagen 13% (cara en la mitad de arriba), rellena abajo con la misma toma desenfocada, pone los subtítulos bajo la barbilla (0.635h) y la llamada a la acción sobre la cabeza (0.225h). Sin círculos decorativos sobre la cara.
- Sello "Powered by" en vertical: arriba a la derecha (y 290), así nunca choca con subtítulos ni con la llamada a la acción.
- Capa: `{ "type": "talking", "face": "carpeta-del-avatar", "position": "full" }`. Voz masculina Kokoro: `em_alex`.

## 7d. Personaje vivo y retoque (2-dic-2026)
- **Capa viva**: si la persona habla todo el video (no hay cuadros quietos), la boca sale de nuestras formas (guiadas por la voz) y **ojos, cejas y movimiento de cabeza salen de su video real**: banda de ojos alineada por cuadro (15 por segundo, en una hoja `live_eyes.jpg`) + pose real de la cabeza (afín suavizada, a la mitad de amplitud, centrada, zoom 4%). Se recorre en ida y vuelta para no saltar. Resultado: parpadeos y gestos reales, sin costuras.
- **Retoque "más joven"** (`tools/avatar-builder/retouch.py`, `--retouch 1.0`): baja solo las líneas oscuras de frecuencia media (surcos junto a la boca, bajo los ojos, frente) y empareja la piel un poco; ojos, cejas, labios, dientes, nariz y pelo protegidos. Se aplica igual a la base, a cada forma de boca y a cada cuadro de ojos, y fuera de cada máscara se pega exactamente la base retocada: sin costuras ni parpadeo del retoque.
- Personaje `rolando` reconstruido así (pedido y aprobado por Rolando).

## 8. Escritor de guiones (storyboard)
- Guion → escenas: oraciones protegiendo decimales y URLs; titulares cortos; viñetas sin el verbo inicial ("ofrecemos…"); ofertas y contactos en escenas propias; paleta de la marca mezclada para fondos.

## 9. Método de trabajo que funcionó
1. Investigar con fuentes (licencias primero: solo Apache/MIT/OFL o propio).
2. Cambiar una cosa, renderizar, **mirar la hoja de cuadros con guías**, medir (LUFS, ms de sincronía).
3. Pruebas automáticas (`node --test tests/video-*.test.mjs tests/avatar-*.test.mjs`).
4. Guardar evidencia en `docs/video-engine/evidence/` y anotar aquí.

## Pendiente (no resuelto todavía)
- Editor web del storyboard en el CRM, cola de render y servidor propio (requieren autorización de gasto).
- Biblioteca de recursos (fotos/videos con licencia propia), voz natural en inglés mejorada, nuevo material de Axira (3–5 min) para un presentador de mejor calidad.
