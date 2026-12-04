# Motor de sincronía de labios

## Formas de boca (visemas)
`rest` (relajada), `mbp` (labios cerrados), `half` (semiabierta; también F/V), `s` (dientes juntos), `e`, `i`, `a`, `o`, `u`.

## 1. Fonética → keyframes (`phonetics.mjs`)
- **Español:** casi una letra = un sonido. Se manejan acentos, “qu/gu” (u muda), “h” muda, “ch”, “ll”, “rr”, “y” vocal/consonante, números y puntuación.
- **Inglés:** reglas de ortografía comunes (th, sh/ch, ph, oo, ee/ea, ou/ow, ai/ay, e final muda, w como “u”).
- Duraciones base (ms a velocidad 1): vocal 92, vocal acentuada 118, M/B/P 72, F 70, S 78, otras consonantes 52, coma 190, punto 330, final 140.
- **Keyframes** solo en vocales (peso 0.85; “a” 0.9), M/B/P (peso 1, cierre), F (half 0.9), S (0.55) y pausas (`rest`). Las demás consonantes solo suman tiempo.
- `weightsAt(keys, ms)` interpola entre el keyframe anterior y el siguiente con `smoothstep` y devuelve pesos normalizados; el resto es `rest`.

## 2. Reloj (`lipsync-player.ts`)
```
posición = pos0 + (ahora − t0) × velocidadAprendida × rate − avOffsetMs
```
- `start(frase)`: arranca el reloj exactamente cuando la voz empieza esa frase (evento `onstart`).
- `boundary(charIndex)`: la voz llegó a una palabra → el reloj **salta** a esa palabra (sin acumular desfase) y aprende la velocidad real.
- `end()`: si la voz no mandó palabras, aprende la velocidad con la duración total de la frase y la guarda **por voz** en el navegador.
- `stop()`: interrupción → la boca vuelve a reposo con la curva de caída (~55 ms).
- Si la voz sigue hablando cuando el timeline ya terminó, la boca hace un movimiento neutro suave en vez de congelarse.
- `probe(charIndex)`: solo para medir (QA); no corrige.

Las frases se cortan en trozos de `chunkChars` (110 por defecto) en puntos y comas: cada trozo es un punto de re-sincronía aun en voces sin eventos de palabra.

## 3. Render (`photo-renderer.ts`)
1. Pide los pesos al reloj (`sample`).
2. Aplica `intensity` y `maxOpen` (lo que excede de la “a” pasa a “e”).
3. Suaviza cada forma con `1 − e^(−dt/τ)`, τ = `attackMs` al abrir y `releaseMs` al cerrar.
4. Dibuja la foto completa con movimiento sutil de cabeza (suma de senos lentos, ±1 px, ±0.2°; no depende del audio) y encima el parche de boca como **promedio ponderado** de las formas activas.

## 4. Volumen
No se usa: la voz del navegador no expone su audio. Cuando se conecte una voz con audio, el volumen podrá modular la intensidad como complemento, nunca como fuente principal.

## 5. Cómo conectar un motor de voz con reloj de audio (Azure / Kokoro)
Implementar `VoiceEngine` y llamar `start(texto)` cuando arranque el audio y `boundary(i)` con los tiempos de palabra del servicio, o reemplazar `sample()` por los visemas con tiempo del servicio leyendo `AudioContext.currentTime`. El render y el componente no cambian.

## 6. Voz precisa con Azure (reloj de audio) — implementado, se activa con la llave
- `AutoVoice` (`azure-voice.ts`) intenta Azure primero y, si no está configurado o falla, usa la voz gratis del navegador sin que el usuario note nada.
- Azure envía un **evento de visema** por cada sonido con su instante exacto dentro del audio. `azure-visemes.mjs` los convierte en keyframes (tabla de 22 visemas → 9 formas). El reloj es la posición real del audio que se está reproduciendo (`SpeakerAudioDestination.currentTime`), así que **no hay estimado ni acumulación**.
- La llave queda en el servidor. `/api/avatar/speech-token` entrega al navegador un token de 10 minutos, solo a páginas del mismo sitio.
- Si Azure rechaza (cuota gratis agotada, sin internet) o el teléfono bloquea el audio por 3 s, se pasa a la voz del navegador por 10 minutos.
- Voces por defecto: `es-PR-KarinaNeural` y `en-US-JennyNeural`. Se cambian con `AZURE_SPEECH_VOICE_ES` / `AZURE_SPEECH_VOICE_EN`.

## 7. Arranque al primer sonido (v2.2)
El navegador dispara "start" antes de que salga el sonido. En la grabación del dueño (Windows) fue ~250 ms antes. Por eso, cuando una voz ya demostró que avisa cada palabra (se recuerda por voz en el navegador), la boca **espera la primera palabra real** antes de moverse, con un máximo de 600 ms. Medido con 250 ms de adelanto simulado: el desfase en la primera palabra bajó de **+250 ms a −1 ms** desde la segunda frase de esa voz. En voces que no avisan palabras no hay forma de saber cuándo sale el sonido; ahí manda el ajuste "Retraso boca/voz".
