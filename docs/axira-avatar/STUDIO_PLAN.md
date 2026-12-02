# AxiomAI Voice & Video Studio — plan de producto propio (investigación 1 dic 2026)

**Decisión del dueño:** plataforma 100 % propia. No se integrará Steve AI, ElevenLabs, HeyGen ni similares. Los modelos abiertos se copian y se ejecutan en el navegador del usuario o en servidores de AxiomAI.

Objetivo: una herramienta propia, vendible, del estilo de **ElevenLabs** (voces) y **Google Vids** (videos con avatar), para AxiomAI y sus clientes. Se construye sobre modelos abiertos con licencia comercial y una aplicación propia alrededor.

## Cómo lo hacen los grandes (lo aprendido)
| Producto | Qué hace | Tecnología |
|---|---|---|
| ElevenLabs | Texto a voz, clonación de voz, diseño de voz, doblaje, agentes de voz, voz a voz | Modelos neuronales propios (transformers/difusión), cobro por carácter |
| Google Vids | Guion o Slides → guion gráfico → video con avatar o voz en off; etiquetas como “[excitedly]” para emoción y ritmo | Gemini + Veo, avatares generativos |
| HeyGen / Synthesia | Avatar que habla desde foto o video de referencia + audio; avatar interactivo en tiempo real | Modelos generativos audio→video en GPU, por partes (streaming) |

Conclusión clave: **la calidad “humana” del movimiento sale de modelos generativos en GPU**, no de pegar fotos de la boca. El motor actual (foto + parches) es gratis y sincroniza bien, pero su techo visual es bajo, sobre todo porque **Axira se construyó con solo 5.6 s de video** (169 cuadros, con risa, giros y manos).

## Piezas abiertas con licencia comercial (verificadas)
| Capa | Opción | Licencia | Requisitos | Uso |
|---|---|---|---|---|
| Voz ligera | **Kokoro-82M** (voces es: ef_dora, em_alex, em_santa) | Apache 2.0 | CPU o navegador (WebGPU/WASM) | **Ya integrada** al generador (`tools/avatar-voice`) |
| Voz premium + clonación | **Qwen3-TTS** (0.6B / 1.7B): clonación con 3 s, diseño de voz por descripción, streaming ~97 ms, 10 idiomas incl. español | Apache 2.0 | GPU (modelos de 2.5–4.5 GB) | Motor “tipo ElevenLabs” |
| Lip sync en tiempo real | **MuseTalk 1.5** | Código MIT; modelo con uso comercial | GPU (30 FPS en V100), cara 256×256 | Axira en vivo de alta calidad |
| Lip sync de video premium | **LatentSync 1.6** | Código Apache 2.0; pesos OpenRAIL | GPU ≥ 18 GB, offline | Videos publicitarios |
| Alineación | Motor propio (`audio-align.mjs`) / Montreal Forced Aligner | Propio / MIT | CPU | Subtítulos, sincronía, edición por palabra |
| Descartadas | F5-TTS, XTTS-v2, Fish Speech (pesos no comerciales o con tope), Wav2Lip, SadTalker | — | — | — |

## Arquitectura propuesta
```
App (Next.js, en el CRM y como producto aparte)
 ├─ Voice Studio: biblioteca de voces, texto→voz, etiquetas de emoción [alegre] [pausa],
 │                diccionario de pronunciación (números, piezas, siglas — spoken.mjs), clonación con consentimiento
 ├─ Video Studio: guion → escenas (LLM) → presentador avatar + voz + subtítulos + marca → MP4 16:9 / 9:16
 └─ Avatar en vivo: conversación por voz en CRM/web
        │
 Cola de trabajos ──► Trabajador GPU (MuseTalk/LatentSync + Qwen3-TTS)   ← costo: GPU
                 └─► Trabajador CPU (Kokoro + motor 2D + ffmpeg)         ← $0 (ya existe)
```

## Fases
| Fase | Qué | Costo | Estado |
|---|---|---|---|
| 1 | Voz natural Kokoro en videos (hecho) y en Axira en vivo (kokoro-js en el navegador); motor 2D con reloj del audio | $0 | Videos: listo. En vivo: siguiente |
| 2 | Prototipo GPU: MuseTalk + Qwen3-TTS con un video nuevo de Axira (2–3 min de frente) | GPU propia o alquilada por hora | Requiere decisión |
| 3 | Video Studio (proyectos, escenas, biblioteca, exportación) y Voice Studio | Desarrollo | — |
| 4 | Empaque comercial multi-cliente, consentimientos, cobro por minuto | — | — |

## Lo que se necesita del dueño
1. **Material de Axira:** 2–3 minutos de video de frente hablando con naturalidad (con parpadeos, sin manos frente a la cara, buena luz, idealmente 1080p). Se puede generar con la misma herramienta de IA con que se creó Axira.
2. **GPU:** una PC con tarjeta NVIDIA (≥ 12 GB para MuseTalk/Qwen3-TTS 0.6B; ≥ 18–24 GB para LatentSync) o GPU alquilada por hora. Sin GPU, la calidad se queda en el motor 2D.
3. **Identidad de voz:** la voz Katie es de Telnyx; para clonar una voz propia hace falta la grabación y autorización escrita de la persona. Alternativa: diseñar una voz única con Qwen3-TTS o usar Kokoro “Dora”.
