# Componentes para la plataforma de video IA de AxiomAI: comparación por área (verificado el 2026-12-02)

Alcance y método. Estas notas **verifican y actualizan** lo que ya está en `research_notes/Plataforma de generación de videos/`, `research_notes/Cómo construir voz y video IA/` y `engine/docs/video-engine/AVATAR_NEURONAL.md`, sin repetirlo. Cuando un dato ya está en esas notas y no lo volví a verificar, lo marco como **(nota previa)** con su fuente original. Todas las consultas se hicieron el **2026-12-02**. Los precios están en USD. Las licencias marcadas **(LICENSE)** se leyeron del archivo LICENSE o README del repositorio oficial en raw.githubusercontent.com. Las de paquetes npm se leyeron del registro npm ese mismo día.

**Páginas bloqueadas** (sin permiso de red o con error, así que no se leyeron): platform.claude.com/docs (precios de Claude), learn.microsoft.com (lista oficial de voces TTS de Azure), cloud.google.com/text-to-speech/docs (lista de voces de Google), ai.google.dev (precios de Gemini y Veo), developers.heygen.com, pixabay.com/service/faq y api.github.com. La página de precios de Azure (azure.microsoft.com) cargó, pero sin montos (muestra "$-").

Leyenda de licencias: ✅ uso comercial libre · ⚠️ comercial con condiciones · ❌ no comercial.

---

## 1. Idea → guion → escenas (LLM con salida estructurada)

### Takeaway
No pude volver a verificar hoy los precios de la API de Claude porque la página oficial estuvo bloqueada, así que no doy cifras. El patrón recomendado no cambia: un LLM devuelve JSON validado contra el mismo esquema de escenas que ya consume el motor (JSON → MP4). Los proyectos abiertos de referencia aceptan varios proveedores, y también modelos locales vía Ollama.

### Cited Findings
| Opción | Qué resuelve | Integración con el stack | Costo | Cuenta/pago | Docs |
|---|---|---|---|---|---|
| Claude API (Anthropic) | Guion, división en escenas, búsquedas de B-roll y prompts de imagen, todo como JSON | SDK de TypeScript desde una ruta de Next.js o desde el worker; validar con zod antes de encolar | **No verificado hoy** (página bloqueada) | Cuenta en la consola y tarjeta | [Precios](https://platform.claude.com/docs/en/about-claude/pricing) |
| Modelos abiertos vía Ollama u otros proveedores | Igual, autoalojado | MoneyPrinterTurbo ya admite OpenAI, Anthropic Claude, Gemini, DeepSeek, Moonshot, Qwen y Ollama local **(nota previa)** — [README](https://www.github.com/harry0703/MoneyPrinterTurbo/blob/main/README-en.md) | Solo el cómputo | No requiere | idem |
| Gemini TTS / Gemini (Google) | Además de texto, Google cobra el TTS por tokens (ver área 3) | — | Ver área 3 | Facturación de Google Cloud | [Precios TTS](https://cloud.google.com/text-to-speech/pricing) |

- Patrón que ya usan los clones abiertos: guion en el idioma del cliente, términos de búsqueda de stock **en inglés** (Pexels y Pixabay indexan en inglés), lista de escenas y luego TTS con marcas de tiempo **(nota previa)** — [MoneyPrinterTurbo](https://www.github.com/harry0703/MoneyPrinterTurbo/blob/main/README-en.md).

### Inferences
- Usar un único esquema JSON (el `scene spec` del motor) como contrato de salida del LLM. Si la validación falla, reintentar una vez con el error en el prompt. Así el proveedor de LLM se puede cambiar sin tocar el renderizador.
- Es una tarea de texto barata comparada con video o avatar: el LLM no es el costo que domina.

### Gaps
- Precios vigentes por millón de tokens de Claude y si "structured outputs" (salida con JSON Schema garantizado) está disponible para todos los modelos: hay que consultarlo en la [página oficial de precios](https://platform.claude.com/docs/en/about-claude/pricing) y en la [documentación](https://platform.claude.com/docs).
- No comparé hoy las licencias de LLM abiertos (Qwen, Llama, etc.).

---

## 2. Imagen y video por escena + bancos de stock

### Takeaway
Para autoalojar, Wan 2.2, Z-Image y Qwen-Image siguen con licencia Apache-2.0 (verificado hoy en LICENSE), lo que permite una cadena 100% Apache: imagen clave → Wan 2.2 I2V. En APIs pagadas, lo más barato verificado por segundo es Veo 3.1 Lite ($0.05/s a 720p), Runway Gen-4 Turbo ($0.05/s) y MiniMax H3 en fal ($0.015–0.03/s). Pexels y Pixabay permiten uso comercial sin atribución dentro de un video editado, pero Pexels prohíbe usar su contenido para construir un servicio competidor y para entrenar IA.

### Cited Findings
**Modelos abiertos (autoalojados)**
| Modelo | Licencia | GPU | Nota |
|---|---|---|---|
| Wan 2.2 | ✅ Apache-2.0 (LICENSE) — [repo](https://github.com/Wan-Video/Wan2.2) | TI2V-5B en 24 GB; A14B necesita 80 GB o cuantización **(nota previa)** | Alibaba no ha publicado pesos abiertos después de Wan 2.2 **(nota previa)** |
| Z-Image (Turbo/base) | ✅ Apache-2.0 (LICENSE) — [repo](https://github.com/Tongyi-MAI/Z-Image) | ~16 GB **(nota previa)** | En fal cuesta $0.005/MP — [fal pricing](https://fal.ai/pricing) |
| Qwen-Image | ✅ Apache-2.0 (LICENSE) — [repo](https://github.com/QwenLM/Qwen-Image) | 20B: 40 GB+ en BF16; cuantizado cabe en tarjetas de consumo **(nota previa)** | Qwen-Image-2.0 es cerrado **(nota previa)** |
| FLUX.1 schnell / FLUX.2 klein-4B | ✅ Apache-2.0 **(nota previa)** | — | En fal, schnell cuesta $0.003/MP — [fal pricing](https://fal.ai/pricing). FLUX.1/2 dev y klein-9B son no comerciales **(nota previa)** |
| LTX-2.x (Lightricks) | ⚠️ Community License: gratis con ingresos anuales < $10M; tiene cláusula de "productos competidores" **(nota previa)** — [LICENSE](https://huggingface.co/Lightricks/LTX-2.3/blob/main/LICENSE) | ≥32 GB **(nota previa)** | Su API oficial (LTX-2.3) cobra Fast $0.06–0.24/s y Pro $0.08–0.32/s — [invideo, ago-2026](https://invideo.io/blog/ai-video-model-pricing) |

**APIs comerciales de video (precio por segundo de salida)**
| Servicio | Precio | Fuente |
|---|---|---|
| Veo 3.1 (Gemini API, audio siempre incluido) | Standard $0.40/s (720p/1080p), $0.60/s (4K) · Fast $0.10/$0.12/$0.30 · Lite $0.05 (720p)/$0.08 (1080p) | [WaveSpeed, 28-sep-2026](https://wavespeed.ai/blog/cost-and-billing/google-veo-3-pricing/); coincide con [invideo, ago-2026](https://invideo.io/blog/ai-video-model-pricing). La página oficial ai.google.dev estuvo bloqueada |
| Veo 3.1 en Vertex AI (sin audio) | Standard $0.20 · Fast $0.08–0.10 · Lite $0.03–0.05 | [WaveSpeed](https://wavespeed.ai/blog/cost-and-billing/google-veo-3-pricing/) (captura del 19-sep-2026) |
| Runway API (1 crédito = $0.01) | Gen-4.5 $0.12/s · Gen-4 Turbo $0.05/s · Aleph 2.0 $0.28/s (mínimo $0.56) · Act-Two $0.05/s · imagen gen4_image $0.05–0.08 | [Runway API docs (oficial)](https://docs.dev.runwayml.com/guides/pricing/) |
| Kling 3.0 Turbo (API oficial) | ¥0.8/s (~$0.11) a 720p | [invideo, ago-2026](https://invideo.io/blog/ai-video-model-pricing) |
| Kling en fal | v2.5 Turbo Pro I2V $0.07/s · v3 Pro $0.14/s | [fal pricing (oficial)](https://fal.ai/pricing) |
| MiniMax H3 en fal | Max I2V $0.03/s · Max Turbo T2V $0.015/s | [fal pricing](https://fal.ai/pricing) |
| Seedance 2 en fal | $0.014 por cada 1,000 tokens | [fal pricing](https://fal.ai/pricing) |
| Luma Ray3.2 (API) | Solo en créditos: 5 s a 720p = 100 créditos, a 1080p = 400; HDR cuesta 2×; se factura en bloques de 5 s. La página **no da la conversión a USD** y su FAQ contradice la tabla | [Luma API pricing (oficial)](https://lumalabs.ai/api/pricing) |
| Sora 2 (OpenAI) | $0.10/s (720p), $0.70/s (pro 1080p); **la API cerraba el 24-sep-2026** | [invideo](https://invideo.io/blog/ai-video-model-pricing) |
| Grok Imagine Video / Pruna P-Video | $0.05–0.08/s / $0.02–0.04/s | [invideo](https://invideo.io/blog/ai-video-model-pricing) |

**Bancos de stock**
| Banco | Uso comercial | Atribución | Restricciones clave | Fuente |
|---|---|---|---|---|
| Pexels | ✅ Licencia mundial, no exclusiva y libre de regalías | No requerida | No se puede vender el contenido "standalone" (los filtros o recortes siguen contando como standalone; combinarlo en una obra nueva no). No usar marcas o logos con fines comerciales ni insinuar respaldo de personas identificables. **Prohíbe usarlo para construir un servicio similar o competidor**, y prohíbe el scraping o copia masiva "incluido machine learning" sin permiso | [Pexels ToS](https://pexels.com/terms-of-service) |
| Pixabay | ✅ Gratis; se puede modificar e integrar en obras nuevas | No requerida | No se puede vender standalone. No marcas o logos comerciales, no usos engañosos ni ilegales con personas identificables, no usarlo como marca. El resumen de la licencia **no menciona IA/ML** | [Pixabay License](https://pixabay.com/da/service/license) |

### Inferences
- Insertar clips de Pexels o Pixabay dentro de videos editados del cliente (con voz, subtítulos y marca) cuenta como "obra nueva". En cambio, ofrecer en la UI una galería que reexponga el catálogo podría chocar con la cláusula de "servicio competidor" de Pexels. Conviene mostrar solo resultados de búsqueda vía su API, con crédito, y no guardar en caché el catálogo.
- Costo de referencia de B-roll pagado para un video de 60 s con 6 escenas de 5 s (30 s generados): Veo 3.1 Lite a 720p ≈ $1.50, Runway Gen-4 Turbo ≈ $1.50, MiniMax H3 Turbo en fal ≈ $0.45 (cálculo propio con los precios citados).

### Gaps
- No pude abrir la página oficial de precios de Gemini y Veo. Las cifras vienen de WaveSpeed e invideo, que coinciden entre sí.
- Falta la conversión de créditos de Luma a USD y los precios de Wan, Veo y LTX en fal (la página de fal no los mostraba).
- No pude leer los términos específicos de la API de Pexels ni el FAQ de Pixabay (error del servidor).

---

## 3. TTS español/inglés y disponibilidad de español de Puerto Rico

### Takeaway
La única evidencia concreta de voces **es-PR** con nombre es Azure: `es-PR-KarinaNeural` (femenina) y `es-PR-VictorNeural` (masculina). Están listadas en un catálogo de terceros (json2video), porque la lista oficial de Microsoft no cargó. Microsoft sí confirma es-PR para reconocimiento de voz. En ElevenLabs hay voces de la comunidad **etiquetadas** "Puerto Rican" (Leo ×2, Veronica), pero la etiqueta la pone quien sube la voz y hay que escucharlas antes de afirmar el acento. Ningún modelo abierto tiene evidencia de acento puertorriqueño: en esos casos, el acento se consigue con la clonación (OpenVoice V2 ya funciona en el motor) o con un fine-tuning.

### Cited Findings
**Servicios comerciales**
| Servicio | es-PR | Precio | Cuenta/pago | Fuente |
|---|---|---|---|---|
| Azure AI Speech | `es-PR-KarinaNeural` (F) y `es-PR-VictorNeural` (M), según catálogo de terceros. es-PR aparece oficialmente en speech-to-text | La página oficial no mostró montos. Nivel gratis F0: 0.5 M caracteres neurales al mes. Hay tarifas aparte para Neural, Neural HD, HD Flash, Custom Voice y Personal Voice (acceso limitado) | Suscripción de Azure + tarjeta | [json2video Karina](https://json2video.com/ai-voices/azure/voices/es-pr-karinaneural/), [json2video Victor](https://json2video.com/ai-voices/azure/voices/es-pr-victorneural/), [MS Learn idiomas](https://learn.microsoft.com/en-my/AZURE/ai-services/speech-service/language-support), [Azure pricing](https://azure.microsoft.com/en-us/pricing/details/speech/) |
| Google Cloud TTS | **No verificado** (la lista de voces no cargó) | Chirp 3 HD $30/M caracteres (1 M gratis al mes) · Neural2 $16/M · WaveNet y Standard $4/M (4 M gratis) · Instant custom voice $60/M · Gemini 2.5 Flash TTS $0.50 por M tokens de entrada / $10 por M tokens de salida (25 tokens = 1 s de audio) · Gemini 3.8 Flash-Lite TTS $6 por M de salida hasta el 31-dic-2026, luego $12 | Facturación habilitada; cobro automático al pasar el nivel gratis | [Google TTS pricing (oficial)](https://cloud.google.com/text-to-speech/pricing) |
| ElevenLabs | Voces de la comunidad etiquetadas "Puerto Rican": Leo (masculina, mediana edad), Leo (masculina, joven) y Veronica (femenina) | Vía Runway API: eleven_v4 $0.05/1k caracteres (desde el 12-oct-2026), v4_turbo $0.03/1k, v3 y multilingual_v2 $0.20/1k. Planes directos **(nota previa)** — [elevenlabs.md](../Cómo%20construir%20voz%20y%20video%20IA/elevenlabs.md) | Cuenta + plan | [json2video ElevenLabs español](https://json2video.com/ai-voices/elevenlabs/languages/spanish/?page=14), [Runway pricing](https://docs.dev.runwayml.com/guides/pricing/) |
| Edge TTS (gratis, sin clave) | Usa el catálogo de voces de Azure; MoneyPrinterTurbo lo trae por defecto **(nota previa)** | $0 | No | [MoneyPrinterTurbo](https://www.github.com/harry0703/MoneyPrinterTurbo/blob/main/README-en.md) — ⚠️ es un servicio no oficial para productos; ver Inferences |

**Modelos abiertos (sin evidencia de acento PR en ninguno)**
| Modelo | Licencia | Español | Nota | Fuente |
|---|---|---|---|---|
| Kokoro-82M (en uso) | ✅ Apache-2.0 (LICENSE) | Sí (con el G2P propio de AxiomAI) | Corre en CPU | [hexgrad/kokoro](https://github.com/hexgrad/kokoro) |
| Qwen3-TTS | ✅ Apache-2.0 (código y tarjeta del modelo) | Sí | Clona con 3 s de audio y trae scripts de fine-tuning **(nota previa)** | [GitHub](https://github.com/QwenLM/Qwen3-TTS) |
| Chatterbox Multilingual | ✅ MIT, pero **retirado comercialmente** desde ago-2026 (sin actualizaciones) **(nota previa)** | Sí (CER es 2.89%) | Marca de agua PerTh | [Resemble](https://www.resemble.ai/resources/chatterbox-multilingual-v3-tts-with-embedded-watermarking-for-25-languages) |
| Orpheus | ⚠️ Apache, pero además aplica la licencia de Llama 3.2; centrado en inglés **(nota previa)** | Preview | GPU | (nota previa) |
| F5-TTS | ❌ pesos oficiales CC-BY-NC-4.0 **(nota previa)** | — | — | (nota previa) |
| XTTS-v2 | ❌ Coqui Public Model License (no comercial) **(nota previa)** | Sí | — | (nota previa) |
| OpenVoice V2 (en uso) | ✅ MIT | Sí | Ya convierte Kokoro a la voz de Rolando (similitud 0.85) | AVATAR_NEURONAL.md |

### Inferences
- Para clientes que pidan "voz boricua" sin clonar: probar Azure `es-PR-KarinaNeural` / `es-PR-VictorNeural` y las voces de ElevenLabs etiquetadas PR, y que oyentes puertorriqueños las validen antes de anunciar el acento.
- Edge TTS usa un endpoint no oficial de Microsoft. Para un producto comercial conviene la API de Azure con clave (con 0.5 M caracteres gratis al mes).

### Gaps
- Lista oficial de voces TTS es-PR de Azure (con estilos o versiones HD) y sus precios por millón: ambas páginas fueron inaccesibles o no mostraron montos.
- Si Google ofrece voces es-PR (es probable que solo tenga es-US/es-ES/es-MX, **sin confirmar**).

---

## 4. Avatares y sincronía labial (lip sync)

### Takeaway
Hay hallazgos nuevos sobre licencias. **LatentSync** tiene LICENSE Apache-2.0 en el repo (la tarjeta de HF dice "openrail"), pero su preprocesamiento usa **InsightFace**, que habría que cambiar por MediaPipe como ya se hizo con MuseTalk. **EchoMimic V3** (Apache-2.0, 12 GB de VRAM), **InfiniteTalk** (Apache-2.0, sobre Wan 2.1 14B) y **LongCat-Video** (MIT) son comercialmente usables. **Sonic es CC BY-NC-SA (❌)**. **Hallo3** tiene código MIT, pero es derivado de CogVideoX-5B y hereda su licencia (⚠️). Entre las APIs, la más barata verificada es sync.so lipsync-1.9 ($1.50/min) y HeyGen Avatar III ($0.60–0.99/min).

### Cited Findings
**Modelos abiertos**
| Modelo | Qué hace | Licencia | Requisitos | Fuente |
|---|---|---|---|---|
| MuseTalk 1.5 (en uso) | Redobla la boca sobre un video real | Código MIT; dependencias MIT/Apache; los pesos se entrenaron con HDTF y piden consultar a sus dueños para comercializar **(nota previa)** | CPU (lento) / V100 a 30 fps | [Creative AI News, sep-2026](https://www.creativeainews.com/articles/open-source-lip-sync-licenses-commercial-use-2026/); AVATAR_NEURONAL.md |
| LatentSync 1.5/1.6 (ByteDance) | Lip sync por difusión latente sobre video | ⚠️ LICENSE del repo **Apache-2.0**; tarjeta HF "openrail". El autor dice que dos datasets son CC BY 4.0 (atribución). El README usa **InsightFace** para alinear caras (reemplazable) | Inferencia: 8 GB (1.5) / 18 GB (1.6) | [LICENSE](https://raw.githubusercontent.com/bytedance/LatentSync/main/LICENSE), [README](https://raw.githubusercontent.com/bytedance/LatentSync/main/README.md), [HF discusión](https://huggingface.co/chunyu-li/LatentSync/discussions/2) |
| LivePortrait | Anima una foto (cabeza y gestos) | ✅ MIT (LICENSE). Existe un nodo ComfyUI (LivePortraitKJ) que usa **MediaPipe en lugar de InsightFace** | GPU recomendable; CPU lento | [LICENSE](https://github.com/KwaiVGI/LivePortrait), [README](https://github.com/KwaiVGI/LivePortrait) |
| EchoMimic V3 (Ant Group) | Foto + audio → video de medio cuerpo; multitarea | ✅ README: "models… licensed under Apache 2.0"; no reclaman derechos sobre lo generado. Base Wan2.1-Fun 1.3B | **12 GB de VRAM** (16 GB en ComfyUI) | [README](https://github.com/antgroup/echomimic_v3) |
| EchoMimic V2 | Medio cuerpo con gestos | ✅ Apache-2.0 (LICENSE del código) | GPU | [repo](https://github.com/antgroup/echomimic_v2) |
| InfiniteTalk (MeiGen) | Doblaje de video y video largo desde audio | ✅ Apache-2.0 (LICENSE.txt); base Wan2.1-I2V-14B-480P (Apache) | 14B; tiene modo de "VRAM muy baja" | [repo](https://github.com/MeiGen-AI/InfiniteTalk) |
| LongCat-Video / Video-Avatar 1.5 (Meituan) | Avatar parlante 480p/720p | ✅ MIT (LICENSE del repo; tarjeta del avatar MIT según Creative AI News) | No publicado | [repo](https://github.com/meituan-longcat/LongCat-Video), [Creative AI News](https://www.creativeainews.com/articles/open-source-lip-sync-licenses-commercial-use-2026/) |
| Hallo3 (Fudan) | Retrato parlante de alta calidad | ⚠️ Código MIT, pero el README dice que es derivado de **CogVideoX-5B** y debe cumplir su licencia (registro; válida hasta 1M visitas/mes según nota previa) | Probado en **H100** | [README](https://github.com/fudan-generative-vision/hallo3) |
| Sonic (Tencent/ZJU) | Retrato parlante | ❌ **CC BY-NC-SA 4.0** (LICENSE) | — | [repo](https://github.com/jixiaozhong/Sonic) |
| Wav2Lip | — | ❌ Uso comercial prohibido | — | [Creative AI News](https://www.creativeainews.com/articles/open-source-lip-sync-licenses-commercial-use-2026/) |

**APIs comerciales**
| Servicio | Precio | Cuenta/pago | Fuente |
|---|---|---|---|
| HeyGen API (prepago sin plan; sin créditos gratis desde feb-2026; los créditos vencen a los 12 meses; 10 videos concurrentes) | Avatar V Digital Twin $7.20/min · Avatar IV: foto $2.31, Digital Twin o Studio $4.83/min · Avatar III: Digital Twin $0.60, Studio o foto $0.99/min · Traducción: $0.57 (solo audio) a $1.50/min (Precision con lip sync) · Crear Digital Twin $2.13 por llamada, foto $1.32. Se cobra por segundo generado; 4K se cobra como 1080p | Compra de créditos en USD | [HeyGen help (oficial)](https://help.heygen.com/en/articles/10060327-heygen-api-pricing-explained) |
| sync.so | Plan base mensual (no incluye créditos): Hobbyist $5, Creator $19, Growth $49 (−5% en uso), Scale $249 (−20%). Por segundo (Hobbyist/Creator): lipsync-1.9 $0.025 (≈$1.50/min) · lipsync-2 $0.05 (≈$3/min) · lipsync-2-pro $0.083 (≈$5/min) · sync-3 $0.133 (≈$8/min) · react-1 $0.167 (≈$10/min) | Plan + pago | [sync.so pricing (oficial)](https://sync.so/pricing) |
| D-ID API | Sin precios oficiales verificados; terceros estiman ~$0.69–0.78 por minuto comercial (Launch/Scale) | — | [Activepieces, 11-nov-2026](https://www.activepieces.com/blog/d-id-pricing-2026-every-plan-cost-and-limit.md) (no verificado) |
| Tavus | Precios de pago = "contactar ventas". Terceros: ~$0.25–0.40/min en conversación en tiempo real (CVI); sin dato para video asíncrono | — | [Activepieces, 2-dic-2026](https://www.activepieces.com/blog/tavus-pricing-plans-per-minute-rates-2026-guide.md) (no verificado) |
| Hedra Character-3 | $1.50/$3.00/$3.75 por min (540p/720p/1080p) **(nota previa)** | — | [AIReiter](https://aireiter.com/blog/musetalk-lipsync-review-cost-vs-paid-apis) |

### Inferences
- Para fotos parlantes con licencia limpia en GPU modesta, **EchoMimic V3** (12 GB, Apache) es el candidato nuevo más fuerte para probar junto a LivePortrait + MuseTalk.
- LatentSync es usable solo si se reemplaza InsightFace por MediaPipe en la alineación, y aun así conviene revisar la discrepancia Apache/openrail antes de vender.
- Costo de referencia: el motor propio en GPU de alquiler costaba ~$0.05–0.25 por minuto terminado (nota previa), frente a HeyGen Avatar III a $0.60/min y sync lipsync-2 a $3/min. Las APIs sirven como respaldo de calidad, no como base.

### Gaps
- Pesos de EchoMimic V3 e InfiniteTalk: con qué datos se entrenaron y si hay restricciones del dataset (similar al caso HDTF de MuseTalk).
- No pude leer el precio de la API de Synthesia ni los precios oficiales de D-ID y Tavus.

---

## 5. Interfaz de edición (timeline, storyboard, subtítulos, importación)

### Takeaway
**Cuidado:** `designcombo/react-video-editor` ahora es **OpenVideo Editor** con la "OpenVideo License". Es gratis solo para personas y empresas de **hasta 3 empleados**; para más se requiere licencia de empresa, y está prohibido revender derivados. Es el mismo modelo que Remotion, que AxiomAI quiere evitar. Las bases permisivas verificadas hoy son Revideo (MIT), Motion Canvas (MIT), Konva (MIT), wavesurfer.js (BSD-3), ffmpeg.wasm (MIT) y Mediabunny (MPL-2.0).

### Cited Findings
| Librería | Versión (npm, 2-dic) | Licencia | Para qué | Fuente |
|---|---|---|---|---|
| designcombo/react-video-editor → OpenVideo | — (`@designcombo/timeline` 5.5.8 no declara licencia en npm) | ⚠️ OpenVideo License: gratis ≤3 empleados; licencia de empresa para el resto (precio por email); no se pueden vender derivados | Editor tipo CapCut en el navegador | [LICENSE](https://raw.githubusercontent.com/designcombo/react-video-editor/main/LICENSE), [README](https://github.com/designcombo/react-video-editor) |
| Revideo | @revideo/core 0.11.0 | ✅ MIT; ahora mantenido por la organización **midrender** ("motor detrás de Midrender") | Video desde código TS; render en el servidor | [README](https://github.com/midrender/revideo) |
| Motion Canvas | @motion-canvas/core 3.17.2 | ✅ MIT | Animaciones por código y editor | [npm](https://registry.npmjs.org/@motion-canvas/core/latest) |
| Mediabunny | 1.66.5 | ✅ MPL-2.0 (copyleft por archivo: los cambios a sus archivos se publican; el código propio no) | Leer, escribir y convertir MP4/WebM con WebCodecs en el navegador | [npm](https://registry.npmjs.org/mediabunny/latest) |
| ffmpeg.wasm | @ffmpeg/ffmpeg 0.12.15 | ✅ MIT (el núcleo ffmpeg es LGPL/GPL según el build) | ffmpeg en el navegador | [npm](https://registry.npmjs.org/@ffmpeg/ffmpeg/latest) |
| Konva | 10.12.0 | ✅ MIT | Lienzo 2D para preview y timeline | [npm](https://registry.npmjs.org/konva/latest) |
| wavesurfer.js | 8.1.1 | ✅ BSD-3-Clause | Onda de audio y regiones (edición de subtítulos sobre la voz) | [npm](https://registry.npmjs.org/wavesurfer.js/latest) |
| @remotion/media-parser | 4.0.548 | ⚠️ "SEE LICENSE IN LICENSE.md" (licencia Remotion) | — evitar | [npm](https://registry.npmjs.org/@remotion/media-parser/latest) |

### Inferences
- Lo recomendable es construir un timeline propio sobre Konva + wavesurfer.js, con preview en canvas y exportación final con ffmpeg/libass en el servidor (el motor actual). Mediabunny serviría para importar medios y hacer cortes rápidos en el navegador.
- Los subtítulos se editarían como regiones de wavesurfer sobre las marcas de tiempo del alineador propio, y se exportarían a ASS para libass.

### Gaps
- No se leyó hoy mediabunny.dev ni los docs de WebCodecs (en la nota previa estaban bloqueados).

---

## 6. Exportación e infraestructura

### Takeaway
Las tres colas candidatas son MIT. pg-boss y Graphile Worker funcionan sobre el Neon actual, con conexión directa no agrupada; BullMQ requiere Redis. Para almacenar video, R2 ($0.015/GB-mes, egreso gratis) sigue siendo más barato que Vercel Blob ($0.023/GB + $0.05/GB transferido en iad1). Además, en el plan Hobby, Blob **se bloquea 30 días** si se pasan los límites. fal alquila GPU por hora (H100 $4.50 de lista, "desde $2.49").

### Cited Findings
**Colas de trabajos**
| Librería | Versión | Licencia | Requiere | Fuente |
|---|---|---|---|---|
| pg-boss | 12.40.1 | ✅ MIT | Postgres (Neon con conexión directa) | [npm](https://registry.npmjs.org/pg-boss/latest) |
| Graphile Worker | 0.18.1 | ✅ MIT | Postgres | [npm](https://registry.npmjs.org/graphile-worker/latest) |
| BullMQ | 6.7.10 | ✅ MIT | Redis/Valkey | [npm](https://registry.npmjs.org/bullmq/latest) |
| Patrón | Las colas en Postgres usan `FOR UPDATE SKIP LOCKED`; los workers deben usar la conexión directa de Neon por el límite de PgBouncer **(nota previa)** | | | [Encore](https://encore.dev/articles/postgres-job-queue-skip-locked) |

**Almacenamiento**
| Servicio | Almacenamiento | Operaciones | Transferencia | Límites | Fuente |
|---|---|---|---|---|---|
| Cloudflare R2 | $0.015/GB-mes (IA $0.01) | Clase A $4.50/M, Clase B $0.36/M | **Egreso gratis**; 10 GB gratis | **(nota previa)** | [R2 pricing](https://developers.cloudflare.com/r2/pricing/) |
| Vercel Blob | $0.023/GB-mes (ejemplo en iad1) | Simple $0.40/M; avanzada $5.00/M (multipart = inicio + 1 por parte + cierre) | $0.05/GB (iad1) + Fast Origin Transfer $0.06/GB en cache miss | Hobby: 1 GB, 10 GB de transferencia; si se excede, **se bloquea 30 días**. Caché máx. 512 MB por blob (los más grandes siempre son miss); archivo máx. 5 TB. Pro: 4,500 ops avanzadas/min | [Vercel Blob pricing (oficial, act. 23-sep-2026)](https://vercel.com/docs/vercel-blob/usage-and-pricing) |
| AWS S3 | No verificado hoy | — | — | — | — |

**Servidores de render y GPU**
| Proveedor | Precio | Fuente |
|---|---|---|
| Hetzner AX42 (8C/16T, 64 GB) | €99/mes + €49 de instalación; AX102 €259; GEX131 GPU RTX PRO 6000 €1,499/mes **(nota previa)** | [Hetzner](https://www.hetzner.com/dedicated-rootserver/) |
| Modal | L4 ~$0.80/h, L40S ~$1.95/h, H100 ~$3.95/h por segundo; Starter $0 con $30/mes de crédito **(nota previa)** | [Modal pricing](https://modal.com/pricing) |
| RunPod | Serverless: L4 $0.75/h, L40S $1.89/h, H100 $5.89/h · Pods: 4090 $0.89/h, L40S $1.09/h **(nota previa)** | [RunPod pricing](https://www.runpod.io/pricing) |
| fal (GPU por hora, lista / "desde") | H100 $4.50 / $2.49 · H200 $6.00 / $2.99 · RTX PRO 6000 $4.00 / $1.99 · B200 $7.99 / $5.49 (no lista A100) | [fal pricing (oficial)](https://fal.ai/pricing) |

**Concurrencia y control de costo en APIs externas:** HeyGen permite 10 videos concurrentes por defecto ([HeyGen](https://help.heygen.com/en/articles/10060327-heygen-api-pricing-explained)); sync.so va de 3 a 50 según el plan ([sync.so](https://sync.so/pricing)); Vercel Pro tiene Spend Management con webhook o pausa del proyecto ([Vercel Blob](https://vercel.com/docs/vercel-blob/usage-and-pricing)).

### Inferences
- MVP: pg-boss en Neon (cola + progreso en una tabla `jobs` que se lee por SSE desde Next.js), workers en un Hetzner AX42 para ffmpeg y MuseTalk en CPU, R2 para medios y GPU por segundo (Modal o RunPod) solo para generación.
- No usar Vercel Blob para los MP4 finales: los videos mayores de 512 MB nunca se cachean, la transferencia cuesta más que R2 y el bloqueo de Hobby podría tumbar la entrega.
- Control de costos: un libro de uso por tenant (segundos de GPU, segundos de API externa × tarifa citada arriba, GB almacenados) con un tope antes de encolar.

### Gaps
- Precio actual de S3 y la política de tráfico de Hetzner. Tampoco verifiqué la página oficial de precios de Modal y RunPod (se toman de la nota previa del 1-dic-2026).
