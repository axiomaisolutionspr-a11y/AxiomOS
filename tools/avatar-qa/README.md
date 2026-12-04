# QA del Axira Avatar Engine

Scripts para medir el motor con una voz real de tiempos conocidos. **No se distribuyen** con el producto.

- `tts.py` / `gen.py`: generan audio y tiempos reales de cada palabra con espeak-ng (GPL, solo herramienta local) en tres velocidades (normal 175, rápida 230, lenta 130 palabras/min).
- `cmp.mjs`: compara la línea de tiempo del motor contra esos tiempos sin navegador.
- `fake.js`: reemplaza `speechSynthesis` en Chrome headless; reproduce los tiempos de espeak y puede enviar o no eventos de palabra (simula Edge/Safari vs Chrome con voces de Google).
- `run.py`: todas las frases ES/EN × 3 velocidades × con/sin eventos; mide desfase por palabra, píxeles cambiados en nariz/ojos, FPS, boca en reposo al terminar, interrupción, respuestas seguidas, móvil con CPU 4× más lenta. `summ.py` resume.
- `capture.py`: video antes/después con audio y cámara lenta.

Requisitos: `npx next dev -p 3123` con `AXIOMOS_CRM_ACCESS_PIN=localtest` (PIN de prueba solo local, no es el del CRM), Playwright para Python, Google Chrome, espeak-ng y ffmpeg. Para el “antes”, un worktree de `main` anterior en el puerto 3124 con una página `/lab-old` que expone `AxiraFace`.
