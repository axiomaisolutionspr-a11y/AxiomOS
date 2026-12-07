# Siguiente nivel del presentador: modelos neuronales abiertos (2-dic-2026)

## Diagnóstico (calificación del dueño: 31%)
El presentador actual cambia entre 8 fotos de boca. Por más retoque y movimiento real de ojos y cabeza, la mandíbula, las mejillas y los dientes no se mueven como en una persona real, y la voz no es la de Rolando. Es una técnica de los años 2000: tiene techo. Lo que usan las plataformas actuales (HeyGen, Synthesia, Google Vids) es **generar la boca con una red neuronal sobre el video real de la persona** y **clonar su voz**.

## Piezas abiertas con licencia comercial (verificadas)
| Pieza | Para qué | Licencia | CPU |
|---|---|---|---|
| MuseTalk 1.5 | Rehace la boca y la mandíbula de un video real al ritmo de cualquier audio (doblaje) | Código MIT; el README oficial dice que el modelo entrenado sirve para cualquier uso, incluso comercial. Dependencias: Whisper (MIT), sd-vae-ft-mse, DWPose (Apache), S3FD, BiSeNet: cada una con su licencia | Sí, lento: un paso de UNet por cuadro (minutos por video de 10 s en 2 núcleos; en servidor de 16 núcleos ≈1 min) |
| OpenVoice V2 | Clona el timbre de voz de una muestra de 10–20 s (sobre la voz Kokoro) | MIT, uso comercial libre; habla español | Sí (hay versión ONNX) |
| LivePortrait | Anima una FOTO (gestos y cabeza) | Código y pesos MIT; **no usar** los detectores de InsightFace (no comerciales): reemplazarlos por MediaPipe (Apache) | Sí, más lento |
| MediaPipe Face Landmarker | 478 puntos de la cara (labios, mandíbula, ojos) para seguimiento y máscaras | Apache 2.0 | Sí, tiempo real |

**Ojo (verificado en el README oficial de MuseTalk, línea de licencias):** los pesos se entrenaron con el conjunto HDTF y datos privados, y piden consultar con los dueños de HDTF los temas de comercialización. Antes de vender videos hechos con MuseTalk hay que confirmarlo; para pruebas internas en QA no hay problema.

Descartados: Wav2Lip (no comercial), modelos de InsightFace (no comerciales), LatentSync (licencia contradictoria entre fuentes: confirmar antes de usar).

## Bloqueo actual
Los pesos se descargan de huggingface.co y storage.googleapis.com, que están bloqueados en este espacio de trabajo (PyPI, npm y descargas de GitHub releases sí funcionan; `pip download mediapipe` funciona pero el paquete no trae los modelos). Se resuelve gratis permitiendo esos dominios en claude.ai → Settings → Capabilities.

## Plan (todo propio, sin GPU, sin suscripciones)
1. Voz de Rolando: Kokoro (texto→voz) + OpenVoice V2 (timbre de Rolando) con su audio del video.
2. Boca neuronal: MuseTalk 1.5 sobre su video real → cuerpo, cabeza, ojos y expresiones reales; solo la boca y mandíbula nuevas. El retoque suave se aplica después a cada cuadro.
3. Seguimiento con MediaPipe (en vez de Haar) para recortes y máscaras exactas.
4. Fotos que hablan: LivePortrait (con MediaPipe) + MuseTalk.
5. Cuando haya presupuesto: el mismo código corre en un servidor CPU de Hetzner (más rápido) o GPU por uso.

## Resultado (2-dic-2026) — funcionando en CPU, sin GPU ni costo
- **Voz clonada** (`tools/avatar-voice/clone_voice.py`, OpenVoice V2 ONNX): Kokoro dice el texto y se convierte al timbre de Rolando. Parecido a su voz real: 0.85 (dos mitades de su propia grabación: 0.93; Kokoro sin convertir: 0.50). 8 s de proceso para 8.6 s de audio.
- **Boca neuronal** (`tools/avatar-neural/musetalk_cpu.py`, MuseTalk 1.5): sobre su video real; seguimiento con MediaPipe (478 puntos) en vez de DWPose/S3FD; máscara propia de mandíbula y boca; color igualado en el borde; **textura real devuelta** (barba de pocos días y poros) fuera de los labios porque el modelo trabaja a 256 px y suaviza. 4.5 s por cuadro en 2 núcleos (6.3 s con retoque) → un video de 10 s tarda ~20 min aquí.
- Memoria: el UNet (3.4 GB) se carga con `mmap` + `assign` (una sola copia) y solo se decodifican los cuadros necesarios; con eso cabe en 8 GB.
- PyTorch: el servidor de la edición CPU está bloqueado; se instala la de PyPI (`torch==2.9.1`, funciona en CPU) y `torchvision==0.24.1 --no-deps`.
- Motor: el personaje `rolando` trae `clone` (voz) y `neural.video` (fuente privada en `assets/characters/rolando/`, fuera de `public/`). Si los modelos están instalados, la capa `talking` usa voz clonada + boca neuronal; si no, vuelve al avatar de fotos. `"engine": "fotos"` fuerza el modo anterior.

## Versión 2 (2-dic-2026): 2.5× más rápida y sin banda gris
- Medición: UNet 0.8 s/cuadro; el decodificador VAE 3.8 s/cuadro era el cuello de botella. Ahora se decodifica con **TAESD** (MIT, mismo espacio latente, 10× más rápido; `--hq` vuelve al VAE completo).
- **Caché por personaje** (`~/.cache/axiomai-neural/`): puntos de la cara, recortes y latentes del video fuente se calculan una sola vez (12 min la primera vez; luego 10 s).
- Mezcla por frecuencias: tono y luz amplios del cuadro real en la piel (sin banda gris), forma de boca y mandíbula del modelo, textura fina real (barba, poros); solo los labios (+ margen fino) quedan 100% del modelo. Todo se calcula en una región alrededor de la cara, no en el cuadro completo.
- Resultado: 2.4–2.6 s por cuadro con retoque (antes 6.6) → 8.6 s de video en ~9 min en 2 núcleos.

## Axira con boca neuronal (2-dic-2026)
- Probada con su video autorizado (5.6 s, 480×576) y voz Kokoro en español (8.1 s) e inglés (7.5 s): 1.6 y 1.2 s por cuadro.
- La nariz no se deforma: la máscara empieza debajo de la nariz; ojos, cabeza, pelo y manos son los del video real. La velocidad de la boca la dicta el audio (Whisper), no reglas fijas.
- Límite: 5.6 s de material se recorren ida y vuelta; con 2–5 min de video maestro la variedad de gestos sería mucho mayor.
