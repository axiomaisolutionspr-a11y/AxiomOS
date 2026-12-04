# Sincronía con el reloj del audio (v2.3)

## El problema que resuelve
Hasta v2.1 la boca seguía un **reloj estimado**: el motor calculaba cuánto dura cada sonido a partir del texto y ajustaba la velocidad cuando la voz avisaba que empezaba una palabra. Chrome (voces de Google) y Chrome Android no envían esos avisos, y ninguna voz del navegador avisa de las **pausas**. Resultado: la boca se adelanta o se atrasa, y sigue "hablando" cuando la voz ya calló.

Ahora, cuando hay **audio real** (archivo subido, grabación, voz de servidor), la boca usa el audio como reloj:

```
guion ──► spoken.mjs ──► texto hablado ─┐
                                        ├─► audio-align.mjs ─► keyframes con tiempos del audio
audio ──► decodeAudioData ──────────────┘                         │
   └──► AudioBufferSourceNode ─► AudioContext.currentTime − latencia de salida ─► reloj de la boca
```

## Alineador (`app/lib/avatar-engine/audio-align.mjs`)
Alineación forzada liviana, sin modelos de IA ni servidor (MIT-compatible, código propio).

1. **Rasgos cada 10 ms** (audio remuestreado a 16 kHz, ventana 25 ms):
   - `db`: energía. `en`: contraste dentro del habla (30 dB bajo el pico). `act`: actividad sobre el ruido de fondo.
   - `dip`: cuántos dB está el cuadro bajo el máximo local (±120 ms). Separa vocales (0–5 dB) de nasales/cierres (> 6–10 dB) sin importar el volumen de la frase.
   - `hf`: proporción de altas frecuencias (S, F, CH) con el **ruido de fondo restado**.
   - `voi`: sonoridad (autocorrelación 80–400 Hz).
2. **Tramos de voz**: silencios ≥ 220 ms separan tramos.
3. **Una pasada de Viterbi segmental** sobre todo el audio. Estados: silencio inicial, las clases fonéticas del guion (vocal, M/B/P, F/V, S, otra consonante), silencio opcional entre palabras, silencio final. Cada estado se busca en una ventana de ±1.6 s alrededor de su posición esperada en **tiempo de habla** (audio sin silencios), así las pausas no escritas no desplazan la búsqueda. Un fonema se puede saltar con costo (la ortografía no siempre coincide con lo que se dice).
4. **Keyframes**: vocal en el centro de su segmento (apertura modulada por la energía real), M/B/P cierra en el centro del cierre, F y S parciales, y **reposo** en todo silencio ≥ 120–150 ms.

Velocidad medida: ~16 ms de cálculo por segundo de audio en un servidor de 2 núcleos (10 s de respuesta ≈ 170 ms).

Sin guion (`audioOnlyKeys`): la boca sigue los núcleos silábicos del audio y se cierra en los silencios; las formas son aproximadas. Se recomienda siempre enviar el guion.

### Parámetros (`TUNE`)
| Parámetro | Valor | Qué controla |
|---|---|---|
| `vDip` / `vDipW` | 10 / 2 | Cuánta caída local (dB) se acepta en una vocal |
| `lDip` / `lDipW` | 10 / 2.5 | Caída mínima para considerar un cierre M/B/P o nasal |
| `durW` | 1 | Peso de la duración esperada de cada fonema |
| `silCost` | 0.8 | Costo de insertar un silencio entre palabras |
| Costo de saltar fonema | ES: V 7 · C 2.5 · L 5 · F/S 4 — EN: V 5 · C 1.5 · L/F/S 3 | Español casi nunca salta; inglés más flexible |

Ajustados por búsqueda en cuadrícula (54 combinaciones) en el corpus y **validados en frases no vistas** (ver EXPERIMENTS.md).

## Reproducción (`app/lib/avatar-engine/audio-voice.ts`)
- `prepareClip(ctx, bytes, guion, idioma)`: decodifica y alinea.
- `AudioClipVoice.play(clip, hooks, offset, velocidad)`: reproduce con Web Audio; entrega `onTimedStart(clock, keys)` al avatar. `clock()` = `(ctx.currentTime − inicio − outputLatency) × velocidad`.
- **Compensación de latencia**: se resta `AudioContext.outputLatency` (o `baseLatency`), lo que tarda el sonido en salir por la bocina. Ajuste fino adicional: parámetro `avOffsetMs` del panel.
- **Interrupción**: `cancel()` detiene la fuente de audio y el avatar recibe `stop()` en el mismo paso: sonido y boca paran juntos.
- **Sin deriva acumulada**: no hay velocidad estimada; el reloj es la posición real del audio.
- **Voz de servidor**: `new AudioClipVoice(fetchAudio)` con cualquier proveedor que devuelva audio (Azure, Kokoro, Telnyx TTS…). Conectar uno requiere autorización del dueño (costo/credenciales).

## Dónde se usa hoy
| Lugar | Reloj |
|---|---|
| Avatar Studio → “Audio real” (`/prospectos/avatar`) | Audio (nuevo) |
| Generador de videos (`tools/avatar-video`) | Audio (nuevo) |
| Axira en vivo con voz Azure configurada | Audio (eventos de visema de Azure) |
| Axira en vivo con voz del navegador (sin proveedor de audio) | Estimado (respaldo v2) |

Para que Axira en vivo use siempre el reloj del audio hace falta una voz que entregue audio (ver COSTS.md, opciones y costos).

## Percepción
Las recomendaciones de difusión (ITU-R BT.1359) indican que el ojo tolera mejor que la imagen se adelante al sonido que lo contrario. El alineador tiene un sesgo medio de −26 a −65 ms (la boca empieza un poco antes), similar a la anticipación natural de los labios.
