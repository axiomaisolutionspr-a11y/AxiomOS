# Plataformas de avatares, edición y video generativo (Synthesia, HeyGen, Descript, Runway, CapCut): ficha técnica para diseñar la plataforma propia de AxiomAI (Axira)

Fecha de consulta de todas las fuentes: **2026-12-02** (salvo que se indique otra fecha de publicación). Precios en USD tal como se publican. Estas notas **complementan** las notas anteriores (`Cómo construir voz y video IA/steve_ai_video_tools.md`, `infra_legal_business.md`, `Plataforma de generación de videos/script_to_video_products.md`, `render_engines_editors.md`). No repito lo que ya está ahí (requisitos del Digital Twin de HeyGen Avatar IV, Studio Avatar de Synthesia a $1,000, la arquitectura de inferencia de HeyGen con DiT en 8 GPU, el motor WebCodecs de Descript, y el motor C++→Wasm de CapCut). Solo marco las **correcciones** a esas notas.

URLs bloqueadas o no obtenidas en esta sesión: `https://www.descript.com/pricing` y `https://runwayml.com/pricing` (bloqueadas por permisos; se usaron en su lugar `descript.com/pricing-new` y `runway.com/pricing?tab=dev`), y `https://developers.synthesia.io/docs/synthesia-api-quickstart` (bloqueada). `capcut.com/pricing` no se consultó.

---

## 1. Synthesia

### Takeaway
Synthesia es un estudio de video corporativo basado en guion y escenas tipo diapositivas. Su modelo actual es **Express-2**: voz clonada por aprendizaje en contexto, más un DiT que genera video a 1080p/30 fps con gestos de manos y sin límite de duración. Los avatares personales se crean ahora **desde una foto** con un video de consentimiento en vivo y están listos en minutos. Los avatares Express-2 **no son compatibles con la API**; solo lo son los Express-1 y los legacy.

### Cited Findings
**Precios (página oficial, con promoción de Cyber Week activa)**
- Basic: $0, 500 créditos/mes, 10 min de video de Studio/mes, 10 min de doblaje/mes, 9 avatares, 1 editor, con marca de agua de Synthesia. Videos con Syren (agente): 1 promocional de hasta 3 min. — [Synthesia Pricing](https://www.synthesia.io/pricing)
- Starter: $19/mes (primer mes $9) o $14/mes anual ($168/año). 1,250 créditos/mes (≈12 min/mes), 16 min de doblaje/mes, más de 125 avatares, 3 avatares personales, 1 editor + 3 invitados, sin marca de agua, avatares hasta 1080p. — [Synthesia Pricing](https://www.synthesia.io/pricing)
- Pro: $89/mes (primer mes $49) o $59/mes anual ($708/año). 6,000 créditos/mes (≈60 min/mes), 78 min de doblaje/mes, más de 180 avatares, 5 avatares personales, 1 editor + 5 invitados, hasta 1080p. — [Synthesia Pricing](https://www.synthesia.io/pricing)
- Todos los planes: más de 140 idiomas y voces, doblaje a más de 70 idiomas y clonación de voz marcada en la tabla comparativa. Syren genera videos de hasta 60 min en planes pagos. La página no menciona exportación 4K. — [Synthesia Pricing](https://www.synthesia.io/pricing)
- **Corrección a notas previas:** `infra_legal_business.md` daba Starter a $29/$18 y Pro a $89/$64, tomados de una tabla de AI Studios (un competidor). La página oficial dice **$19/$14 y $89/$59**, lo que coincide con `script_to_video_products.md`.

**Tipos de avatar (help center)**
- **Stock Express-1:** filmados en estudio, sin gestos de manos, admiten fondo transparente, compatibles con la API. — [Synthesia Help: Which avatar type](https://help.synthesia.io/en/articles/15197011-which-avatar-type-is-right-for-me)
- **Stock Express-2:** con gestos de manos y fondo fijo; **no** compatibles con la API. — [mismo](https://help.synthesia.io/en/articles/15197011-which-avatar-type-is-right-for-me)
- **Synthetic stock:** "fully AI-generated — no real person behind them", con ropa, fondos y b-roll personalizables; no compatibles con la API. — [mismo](https://help.synthesia.io/en/articles/15197011-which-avatar-type-is-right-for-me)
- **Personal Avatar desde foto (Express-2):** se genera de una sola imagen, tiene gestos y ropa y fondos personalizables, no es compatible con la API y requiere Starter o superior. El cupo es Starter 3, Pro 5 y Team/Enterprise ilimitado. — [mismo](https://help.synthesia.io/en/articles/15197011-which-avatar-type-is-right-for-me)
- **Personal Avatar desde video:** ahora "Legacy", con gestos en bucle; no se recomienda. — [mismo](https://help.synthesia.io/en/articles/15197011-which-avatar-type-is-right-for-me)
- **Custom Studio Avatar (Express-1):** $1,000 por avatar, sin gestos, compatible con la API. **Avatar Builder:** crea avatares desde un concepto o prompt de texto, de 1 a 4 opciones a la vez, en todos los planes. — [mismo](https://help.synthesia.io/en/articles/15197011-which-avatar-type-is-right-for-me)

**Flujo para crear un avatar personal desde foto**
- Pasos: Avatars → "Create avatar" → "Create Your Personal Avatar" → "Create my Avatar" → "Express-2 Avatar" → subir foto o usar la webcam → (opcional) grabar muestra de voz para clonarla → grabar y enviar el video de consentimiento. — [Synthesia Help: Personal avatars from photo](https://help.synthesia.io/en/articles/13603121-how-do-i-create-personal-avatars-from-photo)
- Requisitos de la foto: clara y bien iluminada, solo la persona, idealmente de cintura para arriba, mostrando los dientes "for better lip sync". — [mismo](https://help.synthesia.io/en/articles/13603121-how-do-i-create-personal-avatars-from-photo)
- Consentimiento: "live consent video of the same person". Se prohíben figuras públicas y personas sin consentimiento explícito, y se exige mayoría de edad. Una nueva versión del avatar requiere grabar el consentimiento otra vez. Suele estar listo "within minutes", con revisión manual en casos raros. — [mismo](https://help.synthesia.io/en/articles/13603121-how-do-i-create-personal-avatars-from-photo)

**Tecnología publicada: Express-2 (post del 4 de septiembre de 2025)**
- **Express-Voice:** clonación sin fine-tuning, mediante un transformer de dos etapas (autorregresiva + no autorregresiva, ~800M parámetros cada una) que opera sobre grafemas y se condiciona con audio de referencia. Usa el tokenizador RVQ de **Descript**, se entrenó con datos que incluyen YODAS y LibriLight, y se evaluó con WavLM y emotion2vec. Es ahora el TTS por defecto. — [Synthesia: Express-2](https://www.synthesia.io/post/express-2-is-synthesias-next-chapter-for-full-body-expressive-ai-avatars)
- **Express-Video:** tres modelos.
  - **Express-Animate:** movimiento co-speech generado solo a partir del audio, con movimiento y apariencia separados.
  - **Express-Eval:** modelo tipo CLIP entrenado con pares audio-movimiento, que elige el mejor candidato de movimiento en inferencia.
  - **Express-Render:** genera video a 1080p/30 fps y se destiló a **2 pasos de difusión**. Hay una versión Turbo planificada.
  - Sin límite de duración. — [mismo](https://www.synthesia.io/post/express-2-is-synthesias-next-chapter-for-full-body-expressive-ai-avatars)
- Controles creativos: semilla (tomas distintas), "temporal diversity" (cantidad de movimiento), intensidad de la actuación, cambio de encuadre de cámara sin cambiar el audio, y estilos de la misma voz (p. ej. Excited / Neutral). — [mismo](https://www.synthesia.io/post/express-2-is-synthesias-next-chapter-for-full-body-expressive-ai-avatars)
- No se publican métricas de lip sync ni de gestos. Hay una página de investigación de Express-Video en [synthesiaresearch.github.io/express-video](https://synthesiaresearch.github.io/express-video) (no consultada).

**Doblaje/traducción**
- Más de 130 idiomas (135 idiomas y locales en Enterprise). Los planes self-serve tienen una lista más corta, y las variantes regionales como "Spanish (Mexico)" son **solo Enterprise**. El primer doblaje usa un clon de la voz original. — [Synthesia Docs: Video dubbing](https://docs.synthesia.io/docs/video-dubbing)
- El lip sync "consumes twice as many credits" y no está disponible en Basic. — [mismo](https://docs.synthesia.io/docs/video-dubbing)
- Entrada: .mp4/.webm/.mov de hasta 5 GB o 2.5 h, hasta 4K, entre 23.98 y 60 fps. Admite lotes de 10 videos y opciones de subtítulos incrustados, duración Adaptive/Original y formalidad de la traducción. — [mismo](https://docs.synthesia.io/docs/video-dubbing)
- La **Localization API** (developers.synthesia.io/docs/api-reference/localization) acepta hasta 20 idiomas destino por solicitud. La Dubbing API antigua está deprecada. — [mismo](https://docs.synthesia.io/docs/video-dubbing)

**Español**
- Más de 100 voces en español y "23+ different accents" (El Salvador, México, Guinea Ecuatorial, Colombia, Costa Rica, España, Castilian, US Spanish…). **Puerto Rico y el Caribe no aparecen nombrados.** — [Synthesia: Spanish TTS](https://www.synthesia.io/text-to-speech/spanish-es)

**API**
- Endpoint principal `POST https://api.synthesia.io/v2/videos`. También hay plantillas, avatares y voces. — [Synthesia API reference](https://docs.synthesia.io/reference/create-video), [Guide: video from template](https://docs.synthesia.io/reference/guide-create-a-video-from-template)

### Inferences
- Con Express-2 Synthesia pasa de la "clonación por persona" (Express-1 y Studio, entrenados con metraje) a un modelo generalista que anima una sola foto. Esto coincide con HeyGen Avatar 6 y Runway Characters: la tendencia del sector es **foto + audio → video**, sin entrenamiento por persona.
- Que Express-2 no esté en la API sugiere que su coste o latencia de inferencia aún no está optimizado para producción por API (inferencia, no verificado).

### Gaps
- No se obtuvieron precios de Team/Enterprise ni detalles de la API (planes con acceso, límites de tasa): el quickstart estaba bloqueado.
- No se encontró el texto exacto de la declaración de consentimiento de Synthesia.
- No se verificó si existe acento puertorriqueño en la lista completa de voces.

---

## 2. HeyGen

### Takeaway
HeyGen lanzó **Avatar 6** el 17 de noviembre de 2026: avatar desde una foto, más 15–30 s de video opcional como referencia de identidad, generación nativa a 2K, gestos que se piden por prompt junto a palabras concretas, edición de video "hablado" que regenera solo las palabras editadas, y duración que sigue al audio. Es el líder en traducción, con **23 variantes de español, incluida Puerto Rico**. La API v3 es de pago por uso con monedero prepago.

### Cited Findings
**Precios web**
- Free: $0, videos de hasta 1 min, 3 videos/mes con marca de agua, 1 digital twin, 1 clon de voz, traducción a más de 30 idiomas. — [HeyGen Pricing](https://www.heygen.com/pricing)
- Creator: $29/mes ($24/mes anual), 600 créditos, videos de hasta 30 min, hasta 1080p, sin marca de agua, Avatar 6 Turbo y Avatar Lipsync, más de 175 idiomas y dialectos. — [HeyGen Pricing](https://www.heygen.com/pricing)
- Pro: $49/mes con 1,000 créditos (escalable hasta 100,000 créditos por $4,300/mes), hasta **4K**, 30 min, Avatar 6 Pro, 1 Professional Voice Clone. — [HeyGen Pricing](https://www.heygen.com/pricing)
- Business: $149/mes + $20/asiento, 1,500 créditos, videos de 60 min, 4K, 5 digital twins. Enterprise: sin duración máxima y más de 10 twins. — [HeyGen Pricing](https://www.heygen.com/pricing)
- La página no indica la conversión de créditos a minutos.

**API v3 (pago por uso)**

| Producto | Precio por segundo | Equivalente por minuto |
|---|---|---|
| Avatar IV (público, Digital Twin o Photo Avatar) | $0.10 | $6.00 |
| Video Agent (prompt-to-video) | $0.0333 | ≈$2.00 |
| Video Translation, Speed Mode | $0.05 | $3.00 |
| Video Translation, Precision Mode | $0.10 | $6.00 |
| Proofread | $0.0083 | — |
| TTS Starfish | $0.000333 | ≈$0.02 |

- La creación de un Digital Twin o un Photo Avatar cuesta $1 por llamada. Las llamadas con `x-api-key` se descuentan de un monedero USD prepago y las llamadas OAuth se facturan al plan web. — [HeyGen Developers: Pricing](https://developers.heygen.com/docs/pricing)
- Límites: 10 trabajos concurrentes (429 con Retry-After), guion de hasta 5,000 caracteres, audio de hasta 10 min, assets de hasta 32 MB, salida de hasta 50 escenas y 30 min. — [mismo](https://developers.heygen.com/docs/pricing)
- **Conflicto con notas previas:** `script_to_video_products.md` daba "Avatar IV photo avatar $2.31/min" y "Video Agent $5.82/min". La página oficial consultada hoy muestra **$6.00/min y ≈$2.00/min**. Los precios cambiaron o la fuente anterior era otra tabla; hay que usar la de hoy. El precio de Avatar 6 por API no aparece.

**Avatar 6 (tecnología publicada)**
- Publicado el 17 de noviembre de 2026. Basta una foto, con una grabación corta opcional como referencia de identidad. Para avatares hechos con metraje, la persona debe grabar en cámara una declaración de consentimiento **con un código de un solo uso**. — [HeyGen Research: Avatar 6](https://www.heygen.com/research/avatar-6-model)
- "Native 2K", con cada frame generado a 2880×1620. La meta descripción dice "up to 4K", lo que **contradice** al cuerpo del texto. "No fixed duration limit": hay ejemplos de 25–28 min generados de forma continua desde un solo audio. — [mismo](https://www.heygen.com/research/avatar-6-model)
- **Edición de video hablado:** regenera solo las palabras editadas, con la voz de la persona.
  - Lip sync de las palabras nuevas: LSE-C 7.67, frente a 6.25 en la grabación original.
  - Similitud facial 0.913, similitud de voz 0.763, PSNR del metraje no tocado 48.3 dB.
  - Se cambia el 34.4% de los frames. — [mismo](https://www.heygen.com/research/avatar-6-model)
- **Control de movimiento por prompt:** acciones escritas junto a palabras concretas (p. ej. pulgar arriba en "Hello"). También hay podcasts con dos hablantes. — [mismo](https://www.heygen.com/research/avatar-6-model)
- Evaluaciones externas (escala de 5):
  - Lip sync: 4.12 (desde foto) y 4.10 (desde metraje).
  - Naturalidad del movimiento: ~4.0.
  - Contra Seedance 2.5 y Wan 3.0: ganó el 72.4% y el 74.1% de las comparaciones con metraje.
  - "Turing test": los evaluadores eligieron la grabación real el 42.2% de las veces en comparaciones lado a lado. — [mismo](https://www.heygen.com/research/avatar-6-model)
- Ojo: una de las preferencias (frente a Seedance y Wan con 86.5% y 87.9%) la juzgaron **empleados de HeyGen**. Son métricas del propio fabricante. — [mismo](https://www.heygen.com/research/avatar-6-model)
- Página de producto:
  - Pide grabar "at least 15 seconds" en la guía y "30 seconds" en el FAQ, una **inconsistencia** de la propia página.
  - Presets de emoción: Laughing, Whispering, Surprised, Angry, Excited y Custom.
  - Gestos de señalar, contar y dirección.
  - Exporta a 1080p o 2K. — [HeyGen Avatar 6](https://www.heygen.com/models/heygen-avatar-6)

**Consentimiento y controles de marca**
- El Digital Twin queda bloqueado hasta que se graba en webcam la declaración: "I, [Full Name], hereby allow HeyGen to use the footage of me to build a HeyGen avatar." Las cuentas enterprise en lista blanca pueden subir la declaración pregrabada. La persona puede pedir la retirada de su imagen en cualquier momento. — [HeyGen Blog: Consent & brand controls](https://www.heygen.com/blog/ai-avatar-consent-brand-controls)
- Controles de marca:
  - Brand Kit por sub-workspace y "Brand Systems" en Business/Enterprise, con fuentes y colores por defecto en AI Studio.
  - Roles (Super Admin, Developer).
  - Restricción de la creación de avatares personalizados. — [mismo](https://www.heygen.com/blog/ai-avatar-consent-brand-controls)
- La página cita que las obligaciones del Art. 50 de la AI Act de la UE "have applied since August 2, 2026". — [mismo](https://www.heygen.com/blog/ai-avatar-consent-brand-controls)

**Lanzamientos de junio de 2026 (actualizado el 20 de octubre de 2026)**
- Video continuo de 30 min con Avatar III/IV/V, en API y web.
- Look Packs (motor Image N).
- Avatar Realtime API y Cinematic Avatar API (prompt + hasta 3 Looks).
- HyperFrames con renderizado en la nube.
- Speech Cleanup, que cobra por corte.
- Integraciones con Claude, Grok, Cursor y Lovable, publicación nativa en LinkedIn y HeyGen x Stripe.
- Más de 177 idiomas y dialectos y $200M de ARR. — [HeyGen June 2026 release](https://www.heygen.com/blog/heygen-june-2026-release)

**Español y traducción**
- 23 variantes de español: España, México, Estados Unidos, Costa Rica, El Salvador, Guatemala, Honduras, Nicaragua, Panamá, Cuba, **República Dominicana, Puerto Rico**, Argentina, Bolivia, Chile, Colombia, Ecuador, Paraguay, Perú, Uruguay, Venezuela, Guinea Ecuatorial y "Latin America". Hay 85 entradas de idioma. No se indica qué idiomas tienen lip sync y cuáles solo audio. — [HeyGen Help: Translation languages](https://help.heygen.com/en/articles/11391941-video-translation-languages-we-support)

**API docs:** [developers.heygen.com](https://developers.heygen.com) · [Quick start](https://developers.heygen.com/docs/quick-start) · [Avatar consent](https://developers.heygen.com/docs/avatar-consent) · [Precision translation](https://developers.heygen.com/docs/video-translation-precision)

### Inferences
- "Editar el texto y regenerar solo esas palabras con lip sync" es la función más relevante para un producto tipo Axira, porque evita regenerar el video completo. HeyGen ya la mide (LSE-C); un sistema propio puede usar LSE-C/LSE-D (métricas de SyncNet) como criterio de aceptación.
- Que la variante "Puerto Rico" figure en la lista de traducción de HeyGen no garantiza que la voz tenga rasgos fonéticos boricuas (aspiración de /s/, lateralización de /r/); hay que probarlo. No verificado.

### Gaps
- No hay precio de Avatar 6 ni de Avatar V por API.
- No se publica la arquitectura de Avatar 6: el informe técnico enlazado no se leyó. Lo publicado de Avatar IV/V (DiT con flow matching) está en las notas previas.
- No se encontraron la equivalencia exacta de créditos a minutos en la web ni los tiempos de render de Avatar 6.

---

## 3. Descript

### Takeaway
Descript es un editor "basado en texto": se edita la transcripción y eso edita el audio y el video. Incluye el agente **Underlord**, avatares que hacen lip sync al audio del hablante, clonación de voz con consentimiento en inglés, doblaje a 30 idiomas y subtítulos traducidos a 61 idiomas. Tiene API pública y MCP. Regenerate (cambiar palabras con audio y video) funciona **solo en inglés**.

### Cited Findings
**Precios (página `pricing-new`)**
- La página no rotula cuál precio es mensual y cuál anual; lo probable es que el menor sea el anual.

| Plan | Precio | Media/mes | Créditos IA | Exportación | Asientos |
|---|---|---|---|---|---|
| Free | $0 | 1 h | 100 (una vez) | 720p con marca de agua | 1 |
| Hobbyist | $16 / $24 | 10 h | 400/mes | 1080p | 1 |
| Creator | $24 / $35 | 30 h | 800/mes (+1,000 bono promocional) | 4K | 1–3 |
| Business | $50 / $65 | 40 h | 1,500/mes (+1,500 bono) | 4K | hasta 5 |

  — [Descript Pricing](https://www.descript.com/pricing-new)
- Avatares: todos los planes; Business permite avatares personalizados desde foto o texto. Clonación de voz: limitada en Free. Traducción de subtítulos: 61 idiomas. Doblaje de audio: 30 idiomas. — [Descript Pricing](https://www.descript.com/pricing-new)
- Business añade proofread del doblaje y "native-sounding AI speakers" (14 idiomas).
- Brand kit: Creator tiene branding de drive y página; Business tiene Brand Studio. — [Descript Pricing](https://www.descript.com/pricing-new)

**Avatares**
- Se crean desde una foto propia, un prompt de texto o la galería. Se asignan a un hablante del guion y "Descript animates it lip-syncing to your audio". Consumen créditos IA. — [Descript Help: Avatars overview](https://help.descript.com/hc/en-us/articles/34723305545357)

**Clonación de voz (Custom Speaker)**
- La declaración de consentimiento del dueño de la voz debe estar **en inglés**, incluso si se genera en otros idiomas. Las voces se basan en pronunciación de inglés de EE. UU., por lo que "accents may not be preserved". Usa modelos **ElevenLabs** v2, v3 y v4. — [Descript Help: Custom speaker](https://help.descript.com/ai-speech/custom-speaker)
- Pasos: etiqueta de Speaker → icono de micrófono → grabar o subir el consentimiento → nombre → Submit → Save.
- Prohibido clonar a personas fallecidas, a quien no consiente o audio sintético. No se pueden añadir muestras a un clon existente. — [mismo](https://help.descript.com/ai-speech/custom-speaker)

**Regenerate (edición de texto que reescribe audio y video)**
- Se resalta texto → Regenerate → "Audio & video" o "Audio only". También "Smooth" suaviza cortes. Puede cambiar palabras usando un hablante IA autorizado. — [Descript Help: Regenerate](https://help.descript.com/script-editing/regenerate-overview.md)
- "Regenerate currently supports English audio and video only." No funciona con secuencias, b-roll, varios hablantes ni rostro poco visible (en esos casos, solo audio). Pide consentimiento la primera vez. — [mismo](https://help.descript.com/script-editing/regenerate-overview.md)

**API y MCP**
- Funciones:
  - Importar media por URL o archivo, con transcripción automática.
  - Ejecutar ediciones de Underlord: subtítulos, quitar muletillas, Studio Sound y "generate scenes".
  - Crear un proyecto desde un prompt.
  - Publicar a un web link con URLs firmadas del MP4.
  - Exportar la transcripción en TXT, MD, HTML, RTF, DOCX o SRT. — [Descript Help: API](https://help.descript.com/api-and-mcp/api)
- Funcionamiento:
  - Un token por Drive.
  - Responde 402 si se agotan los minutos o créditos.
  - No acepta URLs de YouTube.
  - No permite descargar el render sin publicarlo.
- Hay MCP para Claude, ChatGPT y Cursor. Documentación: help.descript.com/developers.md. — [mismo](https://help.descript.com/api-and-mcp/api), [descript.com/api](https://descript.com/api)
- **Dato cruzado:** Synthesia Express-Voice usa el tokenizador RVQ de Descript. — [Synthesia Express-2](https://www.synthesia.io/post/express-2-is-synthesias-next-chapter-for-full-body-expressive-ai-avatars)

### Inferences
- El paradigma de Descript (transcripción con marcas de tiempo por palabra como fuente de verdad de la línea de tiempo) es el patrón a copiar para el editor de AxiomAI. Además de editar, el texto puede disparar la regeneración parcial de TTS más lip sync (como HeyGen Avatar 6).
- La limitación de Regenerate a inglés deja un hueco de mercado en español con lip sync. Esto es una oportunidad, no un dato verificado de demanda.

### Gaps
- No se obtuvieron los requisitos de imagen ni las restricciones de idioma de los avatares de Descript.
- No se confirmó qué planes incluyen la API.
- No se verificaron los límites de duración ni los formatos de exportación más allá de la resolución.

---

## 4. Runway

### Takeaway
Runway es generación de video cinematográfica (Gen-4.5, Gen-4 Turbo, Aleph 2.0, más modelos de terceros) más captura de actuación (**Act-Two**) y personajes conversacionales en tiempo real (**Characters**, sobre el world model GWM-1). La API cobra a $0.01 por crédito. Act-Two es útil para dar una actuación humana (gestos y caras) a un personaje como Axira a partir de una sola imagen, pero está limitado a 30 s y 720p.

### Cited Findings
**Planes de la app**

| Plan | Mensual | Anual (por mes) | Créditos/mes | Almacenamiento |
|---|---|---|---|---|
| Free | $0 | — | 125 (una sola vez) | 5 GB |
| Standard | $12 | $8.40 | 625 | 20 GB |
| Pro | $28 | $19.60 | 2,250 | 100 GB |
| Max | $76 | $53.20 | 9,500 | 500 GB |

- Standard es "No watermarks" e incluye upscaling 4K. Max añade HDR, ProRes y secuencias de imágenes. El descuento anual es "Extra 30% off first year". — [Runway Pricing](https://runway.com/pricing?tab=dev)
- Créditos en la app: Gen-4.5 12/s; Gen-4 Turbo ~6/s (la cifra de Max implica 5/s, una inconsistencia de la página); Aleph 2.0 28/s. — [Runway Pricing](https://runway.com/pricing?tab=dev)

**API: $0.01 por crédito**

| Modelo / endpoint | Créditos | Equivalente por minuto |
|---|---|---|
| `gen4.5` | 12/s | $7.20/min |
| `gen4_turbo` | 5/s | $3/min |
| `aleph2` | 28/s (mínimo 56) | — |
| `act_two` | 5/s | $3/min |
| `gwm1_avatars`, sesiones en tiempo real | 2 al inicio + 2 por cada 6 s | ≈$0.20/min |
| `gwm1_avatars`, `POST /v1/avatar_videos` | 1 por cada 3 s, + 1 por cada 50 caracteres de guion | ≈$0.20/min + texto |
| TTS (modelos ElevenLabs, p. ej. `eleven_v4_turbo`) | 3 por cada 1,000 caracteres | — |
| `eleven_voice_dubbing` | 1 por cada 2 s | — |

  — [Runway API Pricing](https://docs.dev.runwayml.com/guides/pricing/)

**Act-Two (help center)**
- Entradas: un **video de actuación** (una persona, rostro visible todo el tiempo, encuadre no más abierto que cintura, sin cortes) más un **personaje** (imagen o video con ojos y boca definidos). — [Runway Help: Act-Two](https://help.runwayml.com/hc/en-us/articles/42311337895827)
- Con una imagen de personaje se pueden transferir los **gestos** (pose y cuerpo) y se añade movimiento ambiental. Con un video de personaje se conserva la cámara original y se añade solo el movimiento facial, sin gestos. — [mismo](https://help.runwayml.com/hc/en-us/articles/42311337895827)
- Hasta **30 s**, 5 créditos/s con un mínimo de 3 s, 24 fps. Salida 1280×720 (16:9), 720×1280 (9:16), 960×960 (1:1), entre otros. "Facial Expressiveness" va por defecto a 3. Requiere el plan Standard o superior. Se puede cambiar la voz después ("Change Voice"), aunque puede conservar el acento original. — [mismo](https://help.runwayml.com/hc/en-us/articles/42311337895827)
- Flujo: Apps → "Performance Capture with Act-Two" → subir o grabar la actuación y el personaje → configurar gestos y expresividad → revisar el coste → Generate. — [mismo](https://help.runwayml.com/hc/en-us/articles/42311337895827)

**Characters / GWM-1**
- Lanzado el 9 de marzo de 2026 como API de agente de video en tiempo real. Personajes desde **una sola imagen** "with zero fine-tuning", con expresiones, movimiento de ojos, lip sync y gestos mientras habla y mientras escucha. Casos de uso: soporte, formación y marketing. — [Runway: Introducing Characters](https://runway.com/news/company-news/introducing-runway-characters)
- Voz diseñada por prompt o clonada a partir de una muestra.
- Integraciones:
  - LiveKit: el cliente pone STT, LLM y TTS, y Runway la capa de video.
  - ElevenLabs Agents.
  - Widget embebible con una sola etiqueta script. — [Runway Docs: Characters](https://docs.dev.runwayml.com/characters/)

**Tecnología publicada**
- Gen-4.5 (1 de diciembre de 2025): entrenado e inferido en GPU NVIDIA Hopper/Blackwell. Artificial Analysis Text-to-Video Elo de 1,247, frente a Veo 3 (1,226), Kling 2.5 (1,225) y Sora 2 Pro (1,206), a 30 de noviembre de 2025. No describe la arquitectura. — [Runway Research: Gen-4.5](https://runway.com/research/introducing-runway-gen-4.5)
- Limitaciones declaradas de Gen-4.5: causalidad, permanencia de objetos y "success bias". — [mismo](https://runway.com/research/introducing-runway-gen-4.5)
- Otras publicaciones no consultadas: [Runway Research: Act-One](https://runwayml.com/research/introducing-act-one), [GWM-1](https://runwayml.com/research/introducing-runway-gwm-1) y [Building Runway Characters](https://runwayml.com/news/building-runway-characters).

### Inferences
- Para Axira, `gwm1_avatars` (≈$0.20/min según la tabla de la API) es órdenes de magnitud más barato que HeyGen Avatar IV por API ($6/min). Conviene comparar la calidad del lip sync en español antes de decidir. El coste es un dato; la calidad no está verificada.
- Act-Two sirve para tomas cortas de "personaje animado por actor" (anuncios o reels de 30 s) más que para presentaciones largas.

### Gaps
- No se encontraron la latencia ni la resolución de Characters, ni los idiomas que soporta (¿español?).
- No hay métricas de lip sync de Runway.
- No se leyó la página de investigación de GWM-1.

---

## 5. CapCut (ByteDance), edición para redes sociales

### Takeaway
CapCut es un editor de línea de tiempo para móvil, escritorio y web, con IA integrada: auto-subtítulos, traductor de video con clonación de voz y lip sync, avatares IA y TTS. El plan Pro concentra las funciones de IA y el 4K. Los precios varían por región y plataforma, y CapCut no publica una cifra única en su ayuda. No tiene API pública de edición documentada.

### Cited Findings
- Comparativa Standard vs Pro (14 de abril de 2026; la página indica Apr 2, 2026):
  - Standard: uso personal, sobre todo móvil, unos 100 GB de nube; IA básica (reducción de ruido, loudness).
  - Pro: móvil, escritorio y web, hasta 1 TB; auto captions, AI avatars, camera tracking, contenido generado por IA, plantillas de equipo, bibliotecas de marca y revisión. — [CapCut Help: Standard vs Pro](https://www.capcut.com/help/capcut-standard-vs-pro)
- Cambio de precios (8 de abril de 2026):
  - Los créditos IA de Pro suben de 550 a 1,200 y la nube de Pro, de 100 GB a 1 TB.
  - El precio se muestra "based on your region and platform"; no se dan cifras. — [CapCut Help: New subscription pricing](https://www.capcut.com/help/new-capcut-subscription-pricing)
- Precios de terceros, **no oficiales** (eesel, editado el 20 de mayo de 2026): Standard "around $9.99/month"; Pro $19.99/mes o $179.99/año. El Free exporta hasta 1080p (4K/60 fps/HDR son de Pro) y algunas plantillas añaden marca de agua. — [eesel: CapCut pricing](https://www.eesel.ai/en/blog/capcut-pricing)
- Traductor de video IA:
  - Pasos: subir el video a la línea de tiempo → Audio → Video translator → elegir idioma de origen y destino.
  - Genera audio traducido con "natural voice clones" y lip sync, y opcionalmente subtítulos.
  - Exporta y comparte directamente a YouTube o TikTok.
  - Se presenta como gratuito, solo "in specific regions", sin lista de idiomas. — [CapCut: AI video translator](https://www.capcut.com/tools/ai-video-translator)
- Existe una herramienta dedicada de lip sync. — [CapCut: Lip sync](https://www.capcut.com/fr-fr/tools/lip-sync)
- Tecnología (ya en notas previas): motor C++ compilado a WebAssembly más WebCodecs. — [web.dev CapCut case study](https://web.dev/case-studies/capcut)

### Inferences
- Las funciones "imprescindibles" para video social que AxiomAI debería igualar son subtítulos animados con palabra resaltada, plantillas 9:16, traducción con lip sync y publicación directa. CapCut fija el precio de referencia del consumidor (gratis a ~$20/mes).

### Gaps
- No hay precios oficiales en USD.
- No hay lista de idiomas ni de voces en español (incluido Puerto Rico) del traductor o el TTS de CapCut.
- No se verificó si existe una API pública. No se encontró documentación de desarrollador.

---

## 6. Síntesis transversal para AxiomAI (español de Puerto Rico, avatar propio "Axira")

### Takeaway
En diciembre de 2026 los tres líderes de avatares (HeyGen Avatar 6, Synthesia Express-2 y Runway Characters/GWM-1) han convergido en **avatar desde una sola foto, sin fine-tuning, con gestos generados desde el audio o pedidos por prompt**, y en **consentimiento grabado en vivo** como control. El español de Puerto Rico solo aparece nombrado explícitamente en la traducción de HeyGen.

### Cited Findings
- Una sola imagen basta en:
  - HeyGen Avatar 6. — [HeyGen Research](https://www.heygen.com/research/avatar-6-model)
  - Synthesia Express-2 Personal Avatar. — [Synthesia Help](https://help.synthesia.io/en/articles/13603121-how-do-i-create-personal-avatars-from-photo)
  - Runway Characters. — [Runway](https://runway.com/news/company-news/introducing-runway-characters)
  - Runway Act-Two, para animar un personaje a partir de una actuación. — [Runway Help](https://help.runwayml.com/hc/en-us/articles/42311337895827)
- Consentimiento:
  - HeyGen: declaración en webcam, con código de un solo uso en Avatar 6. — [HeyGen Blog](https://www.heygen.com/blog/ai-avatar-consent-brand-controls), [HeyGen Research](https://www.heygen.com/research/avatar-6-model)
  - Synthesia: video en vivo de la misma persona. — [Synthesia Help](https://help.synthesia.io/en/articles/13603121-how-do-i-create-personal-avatars-from-photo)
  - Descript: declaración de voz en inglés. — [Descript Help](https://help.descript.com/ai-speech/custom-speaker)
- Puerto Rico explícito: solo en la lista de traducción de HeyGen. — [HeyGen Help](https://help.heygen.com/en/articles/11391941-video-translation-languages-we-support)
- Synthesia no lo nombra en su TTS de español. — [Synthesia](https://www.synthesia.io/text-to-speech/spanish-es)
- Variantes regionales en el doblaje de Synthesia: solo Enterprise. — [Synthesia Docs](https://docs.synthesia.io/docs/video-dubbing)
- Dependencia de ElevenLabs: Descript (clonación de voz) y Runway (TTS y doblaje en la API) usan modelos ElevenLabs. — [Descript Help](https://help.descript.com/ai-speech/custom-speaker), [Runway API Pricing](https://docs.dev.runwayml.com/guides/pricing/)
- Arquitecturas publicadas:
  - Synthesia Express-2: TTS de dos etapas de ~800M parámetros, Animate, Eval y Render, con DiT destilado a 2 pasos. — [Synthesia](https://www.synthesia.io/post/express-2-is-synthesias-next-chapter-for-full-body-expressive-ai-avatars)
  - HeyGen Avatar IV/V: DiT con flow matching y superresolución (ver notas previas).
  - Runway: no publica la arquitectura de Gen-4.5.

### Inferences
- Un diseño defendible para AxiomAI, inferido de lo publicado:
  1. TTS con clon de voz de una locutora boricua contratada, con contrato y consentimiento.
  2. Modelo de audio a movimiento (estilo Express-Animate) más un renderizador desde la imagen de referencia de Axira.
  3. Un selector de candidatos con un puntaje de sincronía (estilo Express-Eval o SyncNet LSE-C).
  4. Edición por transcripción (Descript) con regeneración parcial de segmentos (HeyGen Avatar 6).
- Mientras tanto, se puede alquilar el render vía la API de Runway Characters/avatars o de HeyGen.
- Para los subtítulos y los formatos sociales, igualar a CapCut: 9:16, auto-captions y exportación a 1080p o 4K.

### Gaps
- Ningún proveedor publica métricas de lip sync específicas para español ni para acentos caribeños.
- No hay benchmarks independientes (no del fabricante) de lip sync entre HeyGen, Synthesia y Runway en 2026.
