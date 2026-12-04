# AXIOMAI AVATAR ENGINE — KNOWLEDGE BASE

> **Principio (decisión del dueño, 1 dic 2026): plataforma propia.** No depender de Steve AI, ElevenLabs ni de ningún servicio externo. Se usan modelos de código abierto con licencia comercial, copiados y servidos desde la infraestructura de AxiomAI; el producto, los datos y las voces son de AxiomAI.

Biblioteca técnica del motor de avatares de AxiomAI Solutions. Todo lo que funciona, lo que se descartó y por qué, los números medidos y cómo repetir cada resultado sin empezar de cero. Se actualiza en cada cambio del motor.

| Necesito… | Documento |
|---|---|
| Entender el motor en 5 minutos | [README.md](README.md) |
| Diagnóstico de Axira: causa de cada problema y su corrección | [RESEARCH.md §1](RESEARCH.md) |
| Tecnologías investigadas, licencias y decisión | [RESEARCH.md §2](RESEARCH.md) · [LICENSES.md](LICENSES.md) |
| Arquitectura y contratos entre capas | [ARCHITECTURE.md](ARCHITECTURE.md) |
| Sincronía con el **reloj del audio** (alineador, Web Audio, latencia, interrupción) | [AUDIO_CLOCK.md](AUDIO_CLOCK.md) |
| Fonética, coarticulación y visemas ES/EN | [LIP_SYNC_ENGINE.md](LIP_SYNC_ENGINE.md) |
| Construir un avatar nuevo sin deformar la nariz | [FACIAL_LANDMARKS.md](FACIAL_LANDMARKS.md) |
| Panel interno (AxiomAI Avatar Studio) y parámetros óptimos | [CALIBRATION.md](CALIBRATION.md) |
| Producir videos MP4 (Modalidad B) | [VIDEO_GENERATOR.md](VIDEO_GENERATOR.md) |
| Resultados de pruebas medidos | [TEST_RESULTS.md](TEST_RESULTS.md) |
| Registro de experimentos (reproducible) | [EXPERIMENTS.md](EXPERIMENTS.md) |
| Costos por minuto y por cantidad de clientes | [COSTS.md](COSTS.md) |
| Plan de herramienta propia (estilo ElevenLabs / Google Vids) y cómo lo hacen los grandes | [STUDIO_PLAN.md](STUDIO_PLAN.md) |
| Investigación completa: cómo se hicieron ElevenLabs y Steve AI, modelos abiertos, costos, leyes, plan por fases | [INVESTIGACION_VOZ_VIDEO.md](INVESTIGACION_VOZ_VIDEO.md) |
| Español → fonemas propio (sin GPL) para Kokoro en el navegador (97.7 % de coincidencia) | `app/lib/avatar-engine/es-g2p.mjs` · `tools/avatar-voice/browser/` |
| **Voz natural de Axira en vivo** (navegador, servida por nosotros, sin proveedores) | [VOZ_NATURAL.md](VOZ_NATURAL.md) |
| Voz natural gratis (Kokoro) para videos | `tools/avatar-voice/` · [VIDEO_GENERATOR.md](VIDEO_GENERATOR.md) |
| Problemas comunes | [TROUBLESHOOTING.md](TROUBLESHOOTING.md) |
| Voz Azure (opcional, plan gratis) | [AZURE_SETUP.md](AZURE_SETUP.md) |
| Historial y **procedimiento de reversión** | [CHANGELOG.md](CHANGELOG.md) |

## Resumen de lo aprendido (lo más valioso primero)
1. **El reloj manda.** La boca solo coincide con la voz si el reloj de la animación es el reloj del audio. Con la voz del navegador no hay audio accesible; por eso el motor ahora alinea el guion con el audio real (`audio-align.mjs`) y reproduce con `AudioContext.currentTime`. Resultado medido: mediana 21 ms por palabra contra 176–281 ms del reloj estimado, sin deriva en 142 s.
2. **El texto dice QUÉ forma; el audio dice CUÁNDO.** Alineación forzada liviana (sin modelos de IA): energía, contraste local, sonoridad y frecuencias altas + programación dinámica sobre las clases fonéticas del guion.
3. **Primero se convierte el texto a lo que se dice.** "$17.95", "787-450-3679", "PN-4521A", "ATH" se leían como letras. `spoken.mjs` los convierte a palabras (ES/EN) y mantiene el mapa hacia el texto original. El mismo texto hablado debe ir a la voz.
4. **La nariz no se toca.** Solo se reemplaza un parche de labios y mandíbula alineado con rasgos estables (ojos, cejas, puente de la nariz). Medido: 0 píxeles cambiados fuera del parche.
5. **En el silencio, boca en reposo.** Con el reloj del audio la boca se movió en 0–0.3 % del tiempo de silencio; con el reloj estimado, en 21 % (64 % cuando hay pausas no escritas).
6. **Inglés necesita un diccionario.** La ortografía inglesa no predice el sonido; un léxico de ~250 palabras comunes (`en-lexicon.mjs`) bajó el error en inglés a la mitad.
7. **Validar con frases no vistas.** Los umbrales se ajustaron con un corpus y se comprobaron con otro distinto (mismo resultado: mediana 21 ms).

8. **La voz de prueba no es la voz del producto.** espeak (voz robótica) solo sirve para medir. Para escuchar y publicar se usa Kokoro-82M (Apache 2.0, gratis, CPU).
9. **El techo visual del motor 2D lo pone el material:** Axira se construyó con 5.6 s de video. Movimiento humano real = más material (2–3 min) y/o modelos generativos en GPU (MuseTalk, LatentSync). Ver STUDIO_PLAN.md.

## Métodos descartados (y por qué)
| Método | Por qué no |
|---|---|
| Abrir la boca según el volumen | No distingue M/B/P (labios cerrados con sonido) ni O/U (redondeados); se ve "títere". Solo se usa el volumen para modular cuánto abre una vocal. |
| Bajar la velocidad de toda la animación | Esconde el problema; el desfase crece igual con el tiempo. |
| Un visema por letra con corte de 55 ms (v1) | Boca nerviosa y exagerada; la "A" venía de un cuadro de risa. |
| Reloj estimado con velocidad aprendida (v2 sin eventos) | Sin audio no ve las pausas: hasta 690–750 ms de desfase en textos largos. Queda solo como respaldo cuando no hay audio. |
| Wav2Lip, SadTalker, LivePortrait (modelos InsightFace) | Licencias no comerciales. |
| Hallo / EMO | GPU tipo A100 y modelos faciales no comerciales / código no publicado. |
| Alinear en dos etapas (palabras→tramos y luego fonemas) | Fallaba con comas que el hablante no pausa; reemplazado por una sola pasada con ventana en "tiempo de habla". |
| Piper / voces de Hugging Face para pruebas | El entorno de QA no puede descargar de Hugging Face; se usa espeak-ng (con tiempos exactos) solo para medir. |

## Código reutilizable
| Pieza | Archivo | Corre en |
|---|---|---|
| Texto → forma hablada (números, precios, teléfonos, piezas, siglas) | `app/lib/avatar-engine/spoken.mjs` | navegador y Node |
| Alineador audio + guion → keyframes | `app/lib/avatar-engine/audio-align.mjs` | navegador y Node |
| Voz con audio real y reloj del audio | `app/lib/avatar-engine/audio-voice.ts` | navegador |
| Léxico de pronunciación inglés | `app/lib/avatar-engine/en-lexicon.mjs` | ambos |
| Generador de video MP4 | `tools/avatar-video/render.mjs` | Node + ffmpeg |
| Comparación antes/después | `tools/avatar-video/compare.mjs` | Node + ffmpeg |
| Banco de pruebas con verdad de terreno | `tools/avatar-align/*` | Node + Python + espeak-ng |
| Copia funcional del avatar original v1 | `tools/avatar-video/legacy-v1-face/`, `legacy-v1-visemes.mjs` | — |
