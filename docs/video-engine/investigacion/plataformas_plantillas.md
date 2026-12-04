# Plataformas de texto/idea→video: Steve AI, InVideo AI, Pictory, Canva Video y Google Vids (ficha técnica, dic. 2026)

Fecha de consulta de todas las fuentes: **2026-12-02** (salvo que se indique otra fecha de publicación de la fuente).
Complementa (sin repetir) las notas previas: `Plataforma de generación de videos/script_to_video_products.md` y `Cómo construir voz y video IA/steve_ai_video_tools.md`.

**Limitaciones de esta ronda (importante para el redactor):**
- Bloqueadas por permisos (no se leyeron): https://www.steve.ai/pricing, https://pictory.ai/pricing, https://www.canva.com/pricing/, https://help.invideo.io/llms.txt, https://docs.invideo.io/llms.txt.
- Páginas de ayuda de Canva devolvieron error del sitio: https://www.canva.com/help/magic-video/, https://www.canva.com/en_au/help/using-magic-video/. Por eso **Canva se apoya en una fuente secundaria (Magic Hour, blog de un competidor)** y en una página de producto de Canva.
- Precios de Steve AI vienen de un agregador (Toolradar), no de la página oficial.

---

## 1. Funciones principales y flujo paso a paso para crear un video

### Takeaway
Las cinco siguen el patrón entrada (prompt/guion/URL/archivo) → guion/outline por LLM → escenas → medios + voz → editor → exportar. Diferencias: Steve AI ofrece tres "estilos" (animación 2D, IA generativa, live-action con stock); InVideo se convirtió en un "agente" conversacional (Agent Two) con editor de línea de tiempo y 200+ modelos; Pictory es el más documentado (API pública de storyboard); Google Vids usa Storyboard → Diseño → Borrador dentro de Workspace; Canva combina Magic Design (maquetación) con clips generativos cortos (Veo).

### Cited Findings
**Steve AI (Animaker Inc.)**
- Flujo oficial en 3 pasos: (1) escribir el prompt en el "prompt dashboard"; (2) elegir estilo y formato: tono, tipo de video, duración, voz e idioma; la IA genera el guion; (3) descargar y compartir "en alta calidad". — [Steve AI: AI text to video](https://www.steve.ai/ai-text-to-video) (consultado 2026-12-02)
- Tres estilos: **Animación** (personajes 2D animados con habla sincronizada en labios, para explicativos/tutoriales), **IA generativa** (imágenes y clips originales; la página dice que no usa stock ni plantillas) y **Live-action** (empareja el texto con stock de personas/lugares reales, para anuncios y negocios). — [Steve AI](https://www.steve.ai/ai-text-to-video)
- Afirma "7+ Million Creators"; se puede empezar gratis sin tarjeta; la generación de video animado consume créditos (FAQ). La página de productos dice "Trusted by 7M+ Happy Users". — [Steve AI](https://www.steve.ai/ai-text-to-video); [Steve AI products](https://www.steve.ai/products) (solo título visto en búsqueda)

**InVideo AI**
- Productos (según su llms.txt oficial): **invideo** (generador con "200+ AI models" para películas, anuncios, UGC, promos), **invideo agent / Agent Two** (conversacional, con contexto y memoria, enruta trabajo a modelos de imagen/video/audio; sucesor de Agent One), **invideo Editor** (editor de línea de tiempo gratuito con edición semántica, búsqueda de footage, doblaje, post de audio, color), **invideo Studio** (editor de plantillas, solo para usuarios existentes, "grandfathered") e **invideo Desktop** (gratis para macOS 14+; Windows/Linux "coming soon"). — [invideo llms.txt](https://invideo.io/llms.txt)
- Creación: desde prompts de texto o chateando con el agente; flujos del agente cubren casting, storyboard, reencuadre, localización y transiciones; el resultado del agente aparece como **acciones editables en la línea de tiempo** del Editor. No publica un paso a paso detallado. — [invideo llms.txt](https://invideo.io/llms.txt)

**Pictory**
- Modos de entrada (colecciones del centro de ayuda): Text to Video, URL to Video, Images to Video, PPT to Video, Doc to Video, Record, AI Video Editor (editar video existente). — [Pictory KB](https://kb.pictory.ai/en/)
- El flujo URL→video (paso a paso) ya está en las notas previas; vía API el flujo es: `POST /v2/video/storyboard/render` → recibe `jobId` → sondear `GET /v1/jobs/{jobId}` cada 10–30 s hasta `completed`/`failed`. — [Pictory docs: AI Storyboard](https://docs.pictory.ai/guides/text-to-video/ai-storyboard.md)

**Google Vids**
- Flujo "Storyboard" verificado (detalle nuevo respecto a notas previas): (1) nuevo Vid en blanco (o `vids.new`); (2) Archivo → Storyboard; (3) prompt o sugerido, con `@` para adjuntar archivos de Drive (PDF, Slides); (4) Next → outline; (5) editar outline: clic en título de escena para cambiar su prompt, añadir/borrar mosaicos, "Try again" para regenerar; (6) previsualizar diseños al pasar el ratón, elegir uno y "Create the draft video"; (7) revisar: panel Voiceover para revisar guion y reemplazar pistas de voz por escena; reemplazar placeholders (para video: describir el cambio, imágenes de referencia opcionales, opciones, "Generate"). Solo funciona en archivos nuevos, sin editar y sin nombre. — [Google Vids Help: Plan your video with AI](https://support.google.com/docs/answer/15067819?hl=en)
- Nuevo punto de entrada (23-sep-2026): en `vids.new` (escritorio) opción **"Create AI videos"** con Gemini Omni 1.1 Flash, gratis para cualquier cuenta Google/Workspace; incluye plantillas listas (p. ej. lanzamiento de producto). — [Google blog, 23-sep-2026](https://blog.google/products-and-platforms/products/workspace/gemini-omni-in-google-vids/)
- Generación y edición solo en escritorio; en móvil solo se ven videos terminados. — [TechRepublic, 24-sep-2026](https://www.techrepublic.com/article/news-google-vids-free-ai-video-generation-limits/)

**Canva (fuente secundaria)**
- Herramientas de video con IA: **Create a Video Clip** (Veo 3; un clip 16:9 de hasta 8 s con diálogo/efectos/música sincronizados; también documentado un clip de 6 s sin audio), **Magic Media Text to Video** (clip de 4 s), **Image to Video** (clip mudo de 5 s desde una imagen), **Magic Design para video** (propone diseños a partir de una idea o contenido; no genera footage, organiza medios subidos, stock o generados) y **Magic Video** (de 1 a 10 subidas genera una edición vertical de 60 s con cortes, transiciones y música). — [Magic Hour, publicado 11-jun-2026, verificado 13-sep-2026](https://magichour.ai/blog/canva-ai-video-explained-features-pricing-and-whether-its-worth-using-in-2026) (blog de un competidor; las páginas oficiales de ayuda de Canva no cargaron)

### Inferences
- Canva no es un "script-to-video" de extremo a extremo comparable a Pictory/Steve AI: ensambla diseño + clips cortos generativos + edición automática de material propio (inferencia a partir de las funciones descritas).
- La tendencia 2026 (InVideo Agent Two, Vids "Create AI videos") es pasar de asistentes de plantilla a **agentes conversacionales que producen acciones editables en una línea de tiempo**; para AxiomAI conviene diseñar el modelo de datos de la línea de tiempo (JSON) como contrato entre el agente LLM y el editor.

### Gaps
- No se obtuvo el paso a paso oficial del centro de ayuda de InVideo (help.invideo.io bloqueado) ni de Canva (errores del sitio).
- Steve AI no publica documentación detallada de edición por escenas en la página consultada.

---

## 2. Cómo convierten texto/idea/guion en escenas (duración, emparejamiento de visuales, edición)

### Takeaway
Pictory es el único con reglas públicas y verificables: una escena por oración por defecto, máximo 1500 caracteres de narración por escena, la duración de la escena sigue la narración, máx. 250 escenas. Vids genera un outline de escenas editable y clips de 3–15 s. Los demás solo describen el comportamiento a nivel de marketing.

### Cited Findings
- **Pictory API (AI Storyboard):** fuentes por escena `story` o `blogUrl` (modo guion) o `brief` (una sola escena con `prompt`, `videoGoal`, `tone`, `duration`); flags `createSceneOnNewLine` y `createSceneOnEndOfSentence`; sin ninguno, una historia se divide en **una escena por oración** (modo AI Storyboard). Máx. **1500 caracteres de narración por escena** (si no se puede dividir → error 400); **duración de escena sigue la narración**; `duration` del brief 8–500 s (omitirlo deja que la IA decida); máx. **250 escenas** por video; prompt del brief hasta 3900 caracteres; el procesamiento añade 1–3 min al render. — [Pictory docs: AI Storyboard](https://docs.pictory.ai/guides/text-to-video/ai-storyboard.md)
- **Pictory, modo básico:** ambos flags por defecto `false`; con ambos en `false` todo el texto queda en una sola escena; ambos `true` da más cortes. Recomienda texto < 5,000 caracteres; los videos tardan típicamente 3–10 min. — [Pictory docs: Text to video basic](https://docs.pictory.ai/guides/text-to-video/text-to-video-basic.md). *Nota: hay diferencia de comportamiento por defecto entre el modo básico (una escena) y el AI Storyboard (una por oración); ambas citas son de la documentación oficial.*
- **Pictory, visuales por escena** (`background`): búsqueda en stock (por defecto o con `searchFilter`), `visualUrl` (medio propio), `aiVisual` (generado por IA) o `color` (fondo sólido); `elements` añade capas encima del diseño de IA. — [Pictory docs](https://docs.pictory.ai/guides/text-to-video/ai-storyboard.md)
- **Google Vids:** Gemini genera un outline de escenas; cada escena es editable/regenerable; clips generados de **3 a 15 s** (deslizador "Omni pill"); voz en off generada por escena. — [Google Vids Help](https://support.google.com/docs/answer/15067819?hl=en). Con Omni 1.1 Flash: extender escenas con transiciones que mantienen iluminación/personajes/entorno y fijar duración del clip para que coincida con la narración. — [Google blog, 23-sep-2026](https://blog.google/products-and-platforms/products/workspace/gemini-omni-in-google-vids/). La generación Veo "ya no tiene límite de duración" (antes 8 s). — [9to5Google, 17-jun-2026](https://9to5google.com/2026/06/17/google-vids-ai-avatars-free/) *(conflicto aparente con el rango 3–15 s del centro de ayuda; probablemente se refiere a extensión de escenas — no verificado)*.
- **Steve AI:** "la IA empareja tu texto con visuales y construye una secuencia"; el usuario elige duración, tono y tipo antes de generar el guion. No describe estructura de escenas. — [Steve AI](https://www.steve.ai/ai-text-to-video)
- **InVideo:** el agente hace storyboard y "pacing and sequence refinement", cut-downs por plataforma; no publica reglas de duración de escena. — [invideo llms.txt](https://invideo.io/llms.txt)

### Inferences
- Regla implementable para AxiomAI (inspirada en Pictory, verificada): dividir por oración, tope de ~1500 caracteres por escena, duración = duración del TTS de esa escena, tope de escenas por video; exponer flags de división al usuario avanzado.
- Ofrecer dos modos como Pictory: "guion" (usuario pega texto) y "brief" (idea + objetivo + tono + duración objetivo → LLM escribe).

### Gaps
- Ningún proveedor publica su algoritmo de emparejamiento texto→visual (palabras clave vs. embeddings).

---

## 3. Voces (TTS, idiomas, español/Puerto Rico, clonación), avatares, imágenes, stock, música y subtítulos

### Takeaway
ElevenLabs es el proveedor de voz premium recurrente (Pictory, InVideo); Canva usa Murf AI; Vids usa voces propias de Google (español añadido en feb-2026; TTS Gemini 3.8 Flash-Lite con 100+ idiomas anunciado "pronto"). **Ninguna fuente consultada confirma una voz específica de español de Puerto Rico** en ninguna plataforma.

### Cited Findings
**Steve AI**
- Selección de voz e idioma en el paso 2; FAQ: avatares con estilos, voces e idiomas y habla sincronizada; animación con personajes 2D; live-action con stock; la IA puede añadir voz o subtítulos. No da número de voces/idiomas. — [Steve AI](https://www.steve.ai/ai-text-to-video)

**InVideo**
- Voz: generación de voz ElevenLabs, **clonación de voz ElevenLabs**, Sonic 3.5 (voz y sonido). Música: Mureka y ElevenLabs Music. Post: limpieza de diálogo, SFX, mezcla y masterización. Doblaje con traducción y lip-sync (idiomas no listados). — [invideo llms.txt](https://invideo.io/llms.txt)
- Modelos generativos: video Seedance 2.5, Seedance 2.0, Omni Flash, Kling 3.0, Kling AI; imagen Nano Banana, Nano Banana 2, GPT Image 2, Recraft; upscaling Topaz Astra, ByteDance Upscale. Menciona "AI-generated creators" para anuncios UGC (avatares) sin detalle. — [invideo llms.txt](https://invideo.io/llms.txt)
- Stock premium: 100 (Starter), 200 (Plus), 500 (Max) por mes; la página no nombra el proveedor de stock. — [invideo pricing](https://invideo.io/pricing)

**Pictory**
- Voces: Professional/Teams acceso total a voces Standard (60 en inglés + 29 en otros idiomas) y **Premium (73, de ElevenLabs, en 29 idiomas)**; Starter: 34 Standard en inglés + 29 en otros idiomas, sin Premium. Idiomas Standard no ingleses: neerlandés, francés, alemán, italiano, portugués y **español** (no especifica variante). Artículo fechado 18-jul-2024 (posiblemente desactualizado). — [Pictory KB: Which AI voices](https://kb.pictory.ai/en/articles/8468918-which-ai-voices-are-available-on-my-plan)
- Página API: "custom voices in 29 languages". — [Pictory API](https://pictory.ai/pictory-api?nav=mega)
- Los minutos de voz ElevenLabs tienen **cuota separada** de los créditos IA. — [Pictory KB: AI Credits](https://kb.pictory.ai/en/articles/12382079-understanding-ai-credits)
- Créditos IA (moneda única para imágenes, video y avatares). Imágenes 1920×1080 (créditos/imagen): Flux Schnell 0.9; Nano Banana Lite 6; Nano Banana 12; Nano Banana Pro 21; Seedream 3; Amazon Nova Canvas 6. Video (créditos/segundo): Veo 3.1 1080p 30 sin audio / 60 con audio; Omni Flash 19.5 (con audio); Pixverse 720p variable. Avatares (créditos/30 s, cobrados sobre la duración total): stock 22.5, personalizado 52.5. — [Pictory KB: AI Credits](https://kb.pictory.ai/en/articles/12382079-understanding-ai-credits)
- Stock: existe artículo "Why can't I use Getty Images on the Starter plan?" (Getty solo en planes superiores; contenido no leído). — [Pictory KB](https://kb.pictory.ai/en/articles/8468948-why-can-t-i-use-getty-images-on-the-starter-plan)
- Subtítulos vía API: `subtitleStyle`/`subtitleStyleId`/`subtitleStyleName`, `hideSubtitles`; salidas incluyen `srtFile`, `vttFile`, `txtFile`. Avatar configurable por escena (`avatar`). — [Pictory docs](https://docs.pictory.ai/guides/text-to-video/ai-storyboard.md)

**Google Vids**
- 24-feb-2026: avatares y voces en off añadieron **francés, alemán, italiano, coreano, portugués, español y japonés** (base: inglés); no especifica variante regional de español; en guiones mixtos la voz usa el idioma más presente. Avatares+voces: planes Business/Enterprise Starter-Standard-Plus, Essentials, Nonprofits, Education Plus, Google AI Pro/Ultra; solo voces: Education Fundamentals/Standard y **cuentas personales**. — [Workspace Updates, 24-feb-2026](https://workspaceupdates.googleblog.com/2026/02/vids-avatars-voiceovers-new-languages.html)
- Avatares gratis para cuentas gratuitas (anuncio 17-jun-2026, EE. UU. primero); galería de avatares o personalizados con Nano Banana 2; dirigibles (caminar, hablar, interactuar con objetos, insertar productos como "ingredientes"); "emotion steering" para voces "pronto". — [9to5Google, 17-jun-2026](https://9to5google.com/2026/06/17/google-vids-ai-avatars-free/). Avatares personales desde selfie + grabación de voz (ver notas previas).
- TTS Gemini 3.8 Flash-Lite "coming soon": narración en **100+ idiomas** desde guion escrito. — [Google blog, 23-sep-2026](https://blog.google/products-and-platforms/products/workspace/gemini-omni-in-google-vids/)
- Draft incluye stock y/o medios propios (imágenes, video, **música**) y guion+voz por escena. — [Google Vids Help](https://support.google.com/docs/answer/15067819?hl=en)

**Canva**
- Generador de voz IA: escribir/generar guion → elegir voz → generar narración, previsualizar y refinar con prompts; web, iOS y Android; algunas voces gratis, más voces al pagar; **límite 1,000 caracteres por conversión**; la página indica "Use **Murf AI** to convert your text into speech"; selector de idioma y doblaje a otro idioma; no menciona clonación. — [Canva AI voice generator](https://canva.com/features/ai-voice-generator)
- Clip Veo: prompts solo en inglés; el audio generado no se puede editar manualmente. — [Magic Hour (secundaria)](https://magichour.ai/blog/canva-ai-video-explained-features-pricing-and-whether-its-worth-using-in-2026)

### Inferences
- Para español puertorriqueño, ninguno de los cinco lo ofrece de forma verificada; es un diferenciador posible para AxiomAI (p. ej., voz clonada con consentimiento de un locutor boricua vía ElevenLabs, o locales es-PR de Azure — esto último no verificado en esta ronda).
- El patrón de costos de Pictory (créditos por imagen/segundo/30 s de avatar con tarifas distintas por modelo) es un buen modelo de "passthrough" de costos de terceros.

### Gaps
- Número de voces/idiomas de Steve AI e InVideo; si alguno tiene acento caribeño/puertorriqueño.
- Proveedor de stock de InVideo (históricamente iStock — no verificado en 2026) y de Steve AI.

---

## 4. Opciones de edición, límites de duración, formatos, resoluciones de exportación y marcas de agua

### Takeaway
Datos duros escasos fuera de Pictory y Vids. Formatos comunes: 16:9, 9:16, 1:1. Vids: clips 720p/1080p, 50 objetos de video + 50 de audio; SynthID en cada clip. Steve AI: 720p (Basic) → 1080p (Starter) → 2K (Pro) → 4K (Enterprise) según agregador.

### Cited Findings
- **Pictory:** `aspectRatio` `16:9`, `9:16`, `1:1` (`4:5` rechazado con aiStoryboard); no se documenta resolución de salida en esa guía. — [Pictory docs](https://docs.pictory.ai/guides/text-to-video/ai-storyboard.md). Cuota por **video-minutos** = n.º de videos × minutos máximos por video (ejemplo: 60 videos × 20 min = 1,200 min/mes); solo la **primera descarga** de cada proyecto descuenta cuota; renueva el día 1 (artículo actualizado 26-jun-2025). — [Pictory KB](https://kb.pictory.ai/en/articles/9613606-understanding-the-new-video-minute-pricing-structure). Hay artículos sobre quitar la marca de agua de Pictory y sobre marcas de agua del stock en previsualización (no leídos). — [Pictory KB](https://kb.pictory.ai/en/articles/8468876-how-to-remove-the-pictory-watermark-and-branding-from-my-video)
- **Google Vids:** hasta 50 objetos de video y 50 de audio por video; clips 3–15 s; 720p o 1080p; horizontal o vertical. — [Google Vids Help](https://support.google.com/docs/answer/15067819?hl=en). Generación 1080p y upscaling de clips existentes; **SynthID** invisible en cada clip. — [Google blog](https://blog.google/products-and-platforms/products/workspace/gemini-omni-in-google-vids/)
- **Steve AI (agregador):** Basic 720p, Starter 1080p ("unlimited exports without watermark"), Pro 2K, Enterprise 4K. — [Toolradar, precios confirmados 27-nov-2026](https://toolradar.com/tools/steve-ai/pricing)
- **InVideo:** Plus incluye Seedance 2.5 a 1080p y Seedance 2.0 a **4K**; Starter solo Seedance 2.0 Fast/Mini. La página no indica política de marca de agua ni límites de exportación. — [invideo pricing](https://invideo.io/pricing). Edición por lenguaje natural vía agente (transiciones, VFX, color, cut-downs) y ediciones explícitas por CLI/MCP; reencuadre horizontal→vertical expandiendo el plano. — [invideo llms.txt](https://invideo.io/llms.txt)
- **Canva (secundaria):** Magic Design para video en 1920×1080, 1080×1920 o 1080×1080; Magic Video produce 60 s vertical; Veo 16:9 hasta 8 s. — [Magic Hour](https://magichour.ai/blog/canva-ai-video-explained-features-pricing-and-whether-its-worth-using-in-2026)

### Inferences
- Escalonar resolución por plan (720p gratis → 1080p → 2K/4K) y marca de agua en gratis es el estándar; para AxiomAI la marca "Powered by AxiomAI" podría funcionar como marca de agua del plan gratuito.

### Gaps
- Duración máxima total de video de Steve AI, InVideo, Canva y Vids; resolución de exportación de Canva y Vids (no documentado en lo leído); política de marca de agua de InVideo 2026.

---

## 5. Integraciones, API pública y precios actuales

### Takeaway
Pictory tiene la API pública más clara (REST, API key, plan self-serve $79/mes anual). InVideo apuesta por **MCP server + CLI** para agentes (ChatGPT, Claude, Cursor, etc.) en vez de una REST API clásica. Vids y Canva no tienen API de generación de video documentada en lo consultado. Precios: InVideo $20/$60/$150 por asiento/mes (mensual); Steve AI $15–$60/mes (agregador).

### Cited Findings
**InVideo — precios oficiales (por asiento, USD)** — [invideo pricing](https://invideo.io/pricing)
- Starter: $20/mes mensual, $10/mes anual; 400 créditos/mes; ~160 generaciones Nano Banana Pro; ~15 videos Seedance 2 (Fast); hasta 5 asientos; 200 GB; 100 stock premium; solo Agent Two Lite.
- Plus: $60 / $30 anual; 2,000 créditos; ~800 Nano Banana Pro; ~52 Seedance 2; hasta 10 asientos + 10 invitados (190 créditos c/u); 600 GB; 200 stock premium; Agent Two Lite/Pro/Ultra; acceso anticipado.
- Max: $150 / $75 anual; 5,000 créditos; ~2,000 Nano Banana Pro; ~131 Seedance 2; hasta 20 asientos + 20 invitados; 2,000 GB; 500 stock premium; menor costo por crédito ("60% cheaper").
- Créditos no se acumulan al mes siguiente. Enterprise sin detalles. (El ahorro anunciado de Max "$885" no cuadra con $900 calculado.)
- **Integraciones/API InVideo:** MCP server `https://mcp.invideo.io/mcp` (OAuth, sin API key); CLI (`invideo auth login`, https://github.com/invideoio/cli); guías para ChatGPT, Claude, Claude Code, Codex, Cursor, Grok, Replit, Lovable, v0, etc.; docs en https://docs.invideo.io. No describe API REST pública de generación. — [invideo llms.txt](https://invideo.io/llms.txt)

**Pictory**
- API docs: https://docs.pictory.ai (referencia: https://docs.pictory.ai/api-reference). Base `https://api.pictory.ai/pictoryapis`; API key en header `Authorization` (empieza por `pictai_`), obtenida en `https://app.pictory.ai/api-access`. Salidas: `videoURL`, `videoShareURL`, `videoEmbedURL`, `audioURL`, `thumbnail`, SRT/VTT/TXT, `videoDuration`. `saveProject: true` para reabrir/re-renderizar. — [Pictory docs](https://docs.pictory.ai/guides/text-to-video/ai-storyboard.md); [basic](https://docs.pictory.ai/guides/text-to-video/text-to-video-basic.md)
- Planes API: **Self-Serve $79/mes facturado anualmente** — 7,200 video-minutos/año incluyendo 1,440 minutos de voz; voces en 29 idiomas, brand kits, integra con **Make, Zapier y n8n**. **Enterprise**: precio a medida, tarifa única de setup, minutos facturados por uso, 3 meses de onboarding, 3 h de servicios para plantillas. Banner de Cyber Monday: 50% en todos los planes. — [Pictory API](https://pictory.ai/pictory-api?nav=mega)
- Paquetes de créditos IA: 1,000 créditos $25 (único), $25/mes recurrente, 12,000/año $300; créditos no expiran mientras la suscripción esté activa; en equipos se agrupan por asiento (ej. 5 asientos × 50 = 250/mes). — [Pictory KB: AI Credits](https://kb.pictory.ai/en/articles/12382079-understanding-ai-credits)
- Precios de planes de la app (Starter/Professional/Teams) en 2026: **no verificados** (pictory.ai/pricing bloqueado).
- Pictory también promociona hacer videos "directly from your AI assistant" (título en búsqueda; integración LLM). — [pictory.ai/api](https://pictory.ai/api); [docs: use Pictory with LLM](https://docs.pictory.ai/guides/llm-integration/use-pictory-with-llm.md) (no leído)

**Steve AI (agregador; oficial bloqueado)** — [Toolradar, confirmado 27-nov-2026](https://toolradar.com/tools/steve-ai/pricing)
- Basic $15/mes: 5 descargas/mes (extra $5 c/u), 10 créditos de assets premium, 720p.
- Starter $45/mes ($228/año según FAQ): 100 min de video IA/mes, 800 imágenes IA/stock premium, 120 s generativos, 1080p, exportaciones ilimitadas sin marca de agua.
- Pro $60/mes ($468/año): 300 min, 2,400 assets, 120 s generativos, 2K.
- Enterprise a medida: 6,000 min, 48,000 assets, 50 min generativos, 4K. Plan "Generative AI" $1,188/año (solo en FAQ).
- *Conflicto:* las notas previas (Manus, mar-2026) daban Starter $19 anual/$29 mensual, Pro $39/$59, Generative AI $99/$129. Las cifras de Toolradar (nov-2026) son más recientes pero no oficiales.
- API: el fundador mencionó una API en el lanzamiento de Steve AI 2.0 (ver notas previas); no se encontró documentación pública de API en esta ronda.

**Google Vids**
- Gratis para cualquier cuenta Google en vids.new (escritorio); usuarios personales que quieran más generaciones → planes Google AI; Workspace Business/Enterprise con "pools" de generación ampliados y controles de admin. — [Google blog, 23-sep-2026](https://blog.google/products-and-platforms/products/workspace/gemini-omni-in-google-vids/)
- Límite gratis: **6 generaciones de clip o avatar por mes combinadas** (cita del help de Vids según TechRepublic, 24-sep-2026). — [TechRepublic](https://www.techrepublic.com/article/news-google-vids-free-ai-video-generation-limits/); *conflicto:* en jun-2026 eran **10 generaciones/mes** — [9to5Google, 17-jun-2026](https://9to5google.com/2026/06/17/google-vids-ai-avatars-free/). Se asume reducción a 6 con Omni 1.1 (inferencia).
- No se encontró API pública de Vids.

**Canva (secundaria)**
- Usos de IA/mes (cotas superiores): Free hasta 20 usos Standard/Premium, sin Ultra; Pro y Teams hasta 200 Premium o 20 Ultra; Business y Enterprise 400 Premium o 40 Ultra; el clip Veo es herramienta "Ultra" (no en Free ni en pruebas). Sin precios en el artículo. — [Magic Hour](https://magichour.ai/blog/canva-ai-video-explained-features-pricing-and-whether-its-worth-using-in-2026)
- Precios oficiales de Canva no verificados (canva.com/pricing bloqueado).

### Inferences
- Para AxiomAI, exponer la plataforma vía **MCP** (como InVideo) además de REST permitiría que Axira/agentes de terceros creen videos; Pictory demuestra demanda de integraciones Make/Zapier/n8n.
- Modelo de precios recomendable (derivado): suscripción con video-minutos (stock+TTS, barato) + créditos para generativos con tarifas por modelo.

### Gaps
- Precios oficiales vigentes de Pictory (app), Steve AI y Canva; precio por minuto o por crédito de la API de Pictory Enterprise; límites pagados de Vids.

---

## 6. Tecnología o procesos explicados públicamente (verificado vs. inferencia)

### Takeaway
Ninguna de las cinco ha publicado arquitectura interna detallada. Lo verificado son los **proveedores/modelos de terceros** que integran (ElevenLabs, Seedance, Kling, Veo, Nano Banana, Murf, Gemini Omni) y, en Pictory, el contrato de su API de storyboard. Steve AI cita 2 patentes (ver notas previas).

### Cited Findings
- InVideo orquesta "200+ AI models" y lista sus proveedores (ElevenLabs, Seedance, Kling, Omni Flash, Nano Banana, GPT Image 2, Recraft, Mureka, Topaz). — [invideo llms.txt](https://invideo.io/llms.txt). ElevenLabs tiene un caso de cliente sobre InVideo AI (no leído). — [ElevenLabs blog](https://elevenlabs.io/blog/invideo-ai)
- Pictory usa Flux Schnell, Nano Banana (Lite/std/Pro), Seedream, Amazon Nova Canvas, Pixverse, Veo 3.1, Omni Flash, ElevenLabs. — [Pictory KB](https://kb.pictory.ai/en/articles/12382079-understanding-ai-credits); [voces](https://kb.pictory.ai/en/articles/8468918-which-ai-voices-are-available-on-my-plan)
- Canva: TTS con Murf AI ([Canva](https://canva.com/features/ai-voice-generator)); clips con Google Veo 3 ([Magic Hour](https://magichour.ai/blog/canva-ai-video-explained-features-pricing-and-whether-its-worth-using-in-2026); [Tom's Guide](https://www.tomsguide.com/ai/googles-veo-3-video-model-is-now-live-in-canva-heres-how-to-try-it), no leído).
- Google Vids: Gemini (outline), Gemini Omni 1.1 Flash (video), Veo 3.1 (avatares), Nano Banana 2 (avatares personalizados), SynthID (marca de agua). — [Google blog](https://blog.google/products-and-platforms/products/workspace/gemini-omni-in-google-vids/); [9to5Google](https://9to5google.com/2026/06/17/google-vids-ai-avatars-free/); [Workspace Updates](https://workspaceupdates.googleblog.com/2026/02/vids-avatars-voiceovers-new-languages.html)

### Inferences
- Todas son, en esencia, **orquestadores** (LLM + catálogo de modelos de terceros + motor de plantillas/render) más que creadores de modelos propios (excepto Google). Es la vía realista para AxiomAI: router de modelos con tabla de costos por modelo, como Pictory e InVideo.

### Gaps
- Sin blogs de ingeniería, charlas ni patentes detalladas de InVideo, Pictory o Canva sobre su pipeline de render; patentes de Steve AI no revisadas (números no obtenidos).
