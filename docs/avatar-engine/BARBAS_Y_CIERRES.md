# Personajes con barba y cierres de p, b y m

Aprendido con Santa Claus y los Reyes Magos (6–8 dic 2026). Sirve para cualquier personaje, incluida Axira.

## El problema (medido)

- MuseTalk genera la mitad inferior de la cara a 256 px y la "pinta" como piel lisa: bigote y barba embarrados, labios sin textura.
  Gaspar v1: nitidez de la boca 0.71 contra 0.81 de la foto original (embarrado visible a 1.56 s y 4.72 s).
- En piel oscura (Baltasar) los labios salían más claros que la piel.
- El cuerpo animado con LivePortrait hereda la expresión del video que lo mueve, así que puede quedar con los labios entreabiertos todo el tiempo.
  Por eso "cerrar con los labios del cuerpo" no cierra.
- Con barbas densas, SyncNet da confianza baja (1.1–2.2) y la correlación boca–audio no es confiable. No sirve para certificar la sincronía.

## La solución: `tools/avatar-neural/beard_composite.py`

```
python3 tools/avatar-neural/beard_composite.py \
  --body cuerpo.mp4 --mouth m.mp4 --out comp.mp4 \
  --closures closures.json --closed-ref fuente.png
```

1. **Solo los labios salen de MuseTalk.** Todo lo demás (bigote, barba, piel) sale nítido del cuerpo.
2. **El color de los labios** se ajusta, en Lab, a los labios del propio personaje. El contraste de luz se conserva, para que dientes y sombras sigan bien.
3. **Se devuelve la textura fina** del cuerpo, pero nunca sobre dientes ni cavidad.
4. **La barba sigue la quijada.** La caída se calcula como la mitad de la separación interna de los labios (estable aunque la barba confunda el contorno). Hay 6 franjas con resorte amortiguado: la parte baja se mueve menos y con retraso. El arrastre empieza debajo del labio inferior; si empieza más arriba, estira el bigote.
5. **Cierres de p, b y m** con la foto fija de boca cerrada (`--closed-ref`), alineada a cada cuadro con puntos estables de la cara.

Con barba, en `musetalk_cpu.py` usar además `--beard 1`.

## Cómo sacar los tiempos de los cierres

1. Transcribir la voz con Whisper (`openai/whisper-small`, `return_timestamps="word"`).
2. Para cada palabra con p, b, m o v, estimar la posición de la letra dentro de la palabra.
3. Ajustar al **mínimo de energía del audio** en ±120 ms: el breve silencio antes de la explosión de la p o la b es cuando los labios están cerrados.
   Solo con la posición de la letra, 4 de 6 palabras seguían sin cerrar.
4. Guardar la lista de segundos en `closures.json`.

## Verificación (no certificar solo porque la boca se mueve)

- En cada p, b y m, medir la separación interna de los labios (MediaPipe 13–14 entre el ancho de la boca). Cierra si es menor de 0.035.
- Revisar primeros planos en los tiempos citados, comparando antes y después.
- Medir la apertura máxima por palabra: un personaje que "cierra en todo" puede estar casi sin abrir la boca (Melchor: un tercio de la apertura de los otros).

## Resultados (v1 → v2, CPU, sin costo)

| Personaje | Nitidez de la boca (mediana) | Cierres p/b/m | Nota |
|---|---|---|---|
| Melchor | 0.86 → 1.40 | 5/5 → 5/5 | Sigue articulando poco bajo el bigote |
| Gaspar | 0.71 → 1.00 | 4/6 → 6/6 | Bigote nítido otra vez |
| Baltasar | 0.80 → 1.31 | 3/3 → 3/3 | Tono de labios corregido; queda un diente raro a 3.0 s (generado por MuseTalk) |

La confianza de SyncNet no cambió (1.1–1.9). Lo que más falta es una boca nítida de origen: LatentSync a 512 px en GPU.
