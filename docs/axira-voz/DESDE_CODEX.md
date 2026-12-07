# Voz de Axira: lo que se hizo (6 y 7 de diciembre de 2026)

Rama: `codex/voz-axira-20261207`. **No está fusionada a `main` ni toca producción.** Junta en un solo lugar
todo el trabajo de voz y avatar de esta conversación, más los audios y el video de prueba.

## 1. Qué voz se creó

**No se clonó ni se entrenó una voz propia.** Rolando pidió la opción gratis y recomendable. Se decidió:

| Dónde | Voz | Cómo |
|---|---|---|
| Axira en el CRM y en la web (en vivo) | **Karina, español de Puerto Rico (es-PR)** | Voz del navegador o del sistema (Microsoft Edge y Windows la traen gratis). `app/lib/axira-voice.mjs` la pone primero (+200 puntos). Si el equipo no la tiene, usa la mejor voz femenina en español que encuentre (Paulina, Paloma, Dalia…). |
| Inglés | Jenny o Aria (Microsoft) | Igual, desde el navegador. |
| Demo del avatar (`audio/`) | **Piper `es_MX-claude-high`** | Voz abierta que corre local, sin clave ni costo. **Solo para el video de prueba**: no está en el CRM. |

La suscripción de $7.99 "Hablar con Axira" que pagan los clientes **sigue igual**. Rolando lo aclaró: no era un gasto de AxiomAI.

## 2. Con qué herramientas

- **Hablar y escuchar en el CRM:** Web Speech API del navegador (`speechSynthesis` y `SpeechRecognition`). Gratis y sin servidor.
  - `app/lib/axira-voice.mjs`: elige la voz (Karina primero) y prepara el texto para leerlo.
  - `app/components/AxiraVoice.tsx`: esfera grande de Axira, conversación por voz y modo "Axira sola"
    (`/prospectos/simple?axira=solo`, que se instala como app aparte).
  - Habla frase por frase, con un vigilante que evita que se quede trabada en los teléfonos.
  - Si no entiende, prueba otros idiomas de dictado: es-PR → es-US → es-ES → es-MX.
  - No confunde su propio eco con lo que dice el usuario.
- **Interrumpirla como a una recepcionista:**
  - `app/lib/axira-bargein.mjs` deja el micrófono abierto mientras ella habla, piensa o ejecuta.
  - Una palabra que ella no dijo la calla, pero su eco no.
  - Si la corriges mientras busca, vuelve a preguntar con la corrección.
  - Lo que digas mientras ejecuta lo atiende al terminar.
- **No quedarse callada:** `workingPhrase()` le hace decir "Déjame buscarlo en el CRM", "Sigo en eso, ya casi"…
- **Cerebro:** OpenAI Responses API con un esquema JSON estricto (`app/lib/axira-command-ai.mjs`, `app/prospectos/simple/command-ai.ts`).
  Usa el historial de la conversación, memoria del dueño, clasificación de prospectos, actividad de las últimas 48 h y la ventana de 24 h de WhatsApp.
- **Avatar con boca sincronizada (Axira 2):**
  - `scripts/axira2-visemes.py` saca 10 bocas reales y el parpadeo del video de Axira 2.
    Ese video está en Drive: `axira2-prueba-logo-01/axira2-prueba-logo-01/axira2_hablando_logo/final.mp4`, generado con LongCat.
  - Para eso usa **MediaPipe Face Landmarker** (Apache-2.0) y OpenCV.
  - `app/components/axira-live/AxiraFace.tsx` cambia la boca con cada sonido, siguiendo los eventos de palabra de la voz.
    También parpadea y mueve la cabeza.
- **Demo y pruebas:** Piper TTS (voz del demo), ffmpeg y Playwright con Chromium. Las pruebas en el navegador simulan la voz y el micrófono.

## 3. Dónde están los archivos

**En esta rama:**
- `docs/axira-voz/audio/`
  - `voz_demo_axira2.wav`: las 3 frases juntas, 48 kHz.
  - `frase_1.wav`, `frase_2.wav`, `frase_3.wav`: 22 kHz, sacadas de Piper.
  - `frases.json`: texto, inicio y duración de cada frase.
- `docs/axira-voz/video/Axira2_en_vivo_demo.mp4`: Axira 2 hablando en el navegador con esa voz.
- `docs/axira-voz/herramientas/`
  - `generar_voz_demo.py`: vuelve a crear los audios.
  - `grabar_cara_hablando.py` y `prueba_cara_pagina.tsx`: graban la cara hablando.
  - `prueba_voz_*`: prueban la interrupción con voz y micrófono simulados.
  - Los scripts de prueba esperan la página armada en `/tmp/axh*`. Adapta las rutas antes de usarlos.
- `public/axira/face/v3/`: bocas, parpadeo, reposo y `face.json` de Axira 2.
- `scripts/axira2-visemes.py`: genera las imágenes de `public/axira/face/v3/`.

**Lo que no se sube:**
- El modelo de voz de Piper (`es_MX-claude-high.onnx`, 63 MB). Se descarga de `huggingface.co/rhasspy/piper-voices` (es/es_MX/claude/high).
- El modelo `face_landmarker.task` de MediaPipe. Se descarga de `storage.googleapis.com/mediapipe-models/face_landmarker/...`.

**Estado de cada parte:**

| Trabajo | PR | En producción |
|---|---|---|
| Voz Karina | #157 | Sí |
| Inteligencia de Axira, memoria y avisos hablados | #158 | Sí |
| Esfera grande, interrupción y "Axira sola" | #159 | Sí |
| Avatar Axira 2 con boca sincronizada | #165 | Sí |
| Se calla al hablarle y avisa que trabaja | #160 | No; incluido en esta rama |
| Actividad reciente, ventana de WhatsApp, pruebas sin seguimiento, "Ya lo revisé" | #161 | No; incluido en esta rama |

## 4. Qué falta

1. **Fusionar #161**, que ya incluye #160. Están en esta rama, pero no en `main`.
2. **Probar la interrupción en teléfonos reales.** En iPhone, Safari quizás no deja escuchar mientras habla; si pasa, tocar la esfera la interrumpe igual.
3. **Karina no está en todos los equipos.** Edge y Windows la traen. Android y iPhone usan otra voz en español.
   Para la misma voz en todos lados hay dos caminos, y ambos requieren autorización de gasto:
   - Karina de Azure (servicio pago);
   - una voz propia: diseñarla con Qwen3-TTS o clonar a una persona con permiso escrito.
4. **El avatar tiene pocas bocas.** El video de Axira 2 dura solo 6.6 s. Un video de 1 a 2 minutos de ella de frente, hablando y con pausas, daría más bocas y más naturalidad.
5. **Probar el eco y el corte de la voz en Android con la esfera.** No se ha verificado en un teléfono real.
6. **Pagos:**
   - "Hablar con Axira" ($7.99) está solo en el modo de prueba de Stripe.
   - Falta activar la cuenta en vivo y poner en producción la clave secreta en vivo, el precio en vivo y la firma del webhook en vivo.
   - Faltan los planes Básico y Pro, el cobro desde la web, los enlaces de pago del CRM y de Axira, y el módulo de cobros para clientes.
   - El IVU queda apagado hasta enmendar el registro en SURI.

## 5. Claves y servicios que usa (solo nombres)

| Variable | Para qué |
|---|---|
| `OPENAI_API_KEY` / `AXIRA_ASISTE_OPENAI_API_KEY` | Cerebro de Axira (OpenAI) |
| `OPENAI_MODEL` / `AXIRA_ASISTE_MODEL` / `AXIRA_COMMAND_EFFORT` | Modelo y esfuerzo de razonamiento |
| `DATABASE_URL` | Base de datos Neon (memoria de Axira, prospectos, mensajes) |
| `AXIOMOS_CRM_ACCESS_PIN` | Entrada al CRM |
| `AXIOMOS_TENANT_ID` | Empresa en la memoria de Axira |
| `DUALHOOK_API_KEY`, `WHATSAPP_PHONE_NUMBER_ID` | Mensajes de WhatsApp |
| `RESEND_API_KEY`, `EMAIL_ENABLED`, `EMAIL_ALERT_FROM`, `EMAIL_ALERT_TO`, `AXIRA_RESUMEN_HORA` | Resumen y recordatorios por correo (Resend) |
| `CRON_SECRET` | Tareas programadas de Vercel |
| `STRIPE_SECRET_KEY`, `STRIPE_PRICE_VOZ_AXIRA`, `STRIPE_WEBHOOK_SECRET` | Cobro de "Hablar con Axira" (Stripe) |
| `VERCEL_ENV` | Saber si es producción (en Preview no se envía nada real) |

**Sin clave:**
- La voz y el micrófono: Web Speech API y Karina del sistema.
- Piper.
- MediaPipe.
- ffmpeg.
- Playwright.

**Servicios:** Vercel (hospedaje), Neon (base de datos), OpenAI, Dualhook y Meta (WhatsApp), Resend (correo), Stripe (pagos, solo en modo de prueba) y Google Drive (videos y bocas fuente).
