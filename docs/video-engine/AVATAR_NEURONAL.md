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
