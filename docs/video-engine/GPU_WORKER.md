# Servidor GPU propio (opcional) — contrato

El motor funciona completo sin GPU. Dos funciones necesitan un servidor con GPU **nuestro**, con modelos abiertos de licencia comercial:

| Tarea | Modelo | Licencia | Qué hace |
|---|---|---|---|
| `i2v` | Wan 2.2 (TI2V-5B) | Apache 2.0 | Clip animado de hasta 10 s desde un texto o una imagen (personas, animales, lugares) |
| `talk` | MuseTalk 1.5 | MIT | Mueve la boca de una foto o un video al ritmo de nuestra voz |

Se activa con la variable `AXIOM_GPU_WORKER=https://…` (no hay valor configurado). Sin ella:
- fondo `generated` → imagen con movimiento de cámara (si se dio `image`) o degradado de marca;
- capa `talking` con una carpeta de avatar (`manifest.json`) → motor propio en CPU, gratis;
- capa `talking` con una foto o video suelto → error claro que explica cómo crear el avatar gratis.

## Protocolo
`POST {AXIOM_GPU_WORKER}/{tarea}` con JSON; la respuesta es el MP4 (H.264).

- `/i2v`: `{ prompt, image: base64|null, seconds ≤10, w, h, fps, seed }`
- `/talk`: `{ face: base64, faceName, audio: base64 (WAV), fps }`

## Costo y autorización
Rentar GPU cuesta dinero: no se contrata nada sin autorización expresa del dueño. Cuando se apruebe, la opción más barata es una GPU de 24 GB alquilada por uso (se enciende solo mientras se generan videos) con tope mensual.
