# Avatares de cuerpo completo, gestos, escenarios e interacción entre avatares (estado a diciembre de 2026)

Consultado el 2026-12-03 (sesión del 2026-12-02/03). Complementa, sin repetir, `ingenieria_avatares.md` (lip sync, MuseTalk, métricas, TTS) y `Plataformas de video y componentes/` (`componentes.md`, `plataformas_avatares.md`). Lo marcado **(nota previa)** viene de esas notas y no se volvió a verificar.

Licencias: se leyeron el LICENSE (raw de GitHub) o el README/tarjeta de cada repo el 2026-12-03. Límites de red de la sesión: `modal.com` y `www.runpod.io` estaban bloqueados para curl (RunPod sí se leyó con WebFetch; Modal no se pudo leer). Las páginas de modelos de fal se leyeron con WebFetch.

---

## 1. Modelos abiertos de generación de cuerpo y medio cuerpo guiados por audio o pose (2025–2026)

### Takeaway
Casi todo el campo abierto se apoya en Wan 2.1/2.2 y tiene licencia comercial limpia: Apache-2.0 o MIT. Las excepciones que hay que descartar o tratar con cuidado son **HunyuanVideo-Avatar** (Tencent Community License, que **no aplica en la UE, el Reino Unido ni Corea del Sur** y prohíbe usar sus salidas para mejorar otros modelos), **MatAnyone** (no comercial) y **LBM** (CC BY-NC). Para **dos personas hablando en el mismo cuadro**, los modelos abiertos verificados son MultiTalk, InfiniteTalk (checkpoint "multi"), LongCat-Video-Avatar 1.5/1.6 y HunyuanVideo-Avatar. Para **caminar y movimiento de cuerpo completo**, la vía abierta fiable es copiar el movimiento de un video conductor grabado (Wan2.2-Animate, UniAnimate-DiT, MimicMotion, Animate-X), no generarlo desde el audio. Ningún modelo es viable en CPU.

### Cited Findings

**Tabla de licencias, requisitos y velocidad (lo publicado en cada repo)**

| Modelo | Qué hace | Licencia (fuente leída) | VRAM / velocidad publicada | Duración / resolución | Fuente |
|---|---|---|---|---|---|
| **Wan2.2-S2V-14B** | Imagen + audio (+ prompt, + **video de pose** opcional) → video | ✅ Apache-2.0 ("The models in this repository are licensed under the Apache 2.0 License") | Una GPU: "at least 80GB VRAM"; los ejemplos multi-GPU usan 8 GPU. Los tiempos solo aparecen en una imagen | La duración sigue al audio si no se fija `--num_clip`; 480P y 720P (ejemplo 1024×704) | [HF Wan2.2-S2V-14B](https://huggingface.co/Wan-AI/Wan2.2-S2V-14B) |
| **Wan2.2-Animate-14B** | Imagen de personaje + **video conductor**. Modo *animation* (el personaje imita el movimiento) y modo *replacement* (sustituye a la persona del video, con `--use_relighting_lora`) | ✅ Apache-2.0, con restricciones de uso (contenido dañino o engañoso) | VRAM y tiempo no publicados en texto; una GPU usa `--offload_model True --convert_model_dtype` | Preprocesado a `--resolution_area 1280 720`; **no usa audio** | [HF Wan2.2-Animate-14B](https://huggingface.co/Wan-AI/Wan2.2-Animate-14B) |
| **InfiniteTalk** (MeiGen) | Imagen→video y **video→video (doblaje)**, una o varias personas | ✅ Apache-2.0 | Sin VRAM mínima publicada; modo de muy poca VRAM `--num_persistent_param_in_dit 0`; cuantización fp8 (una GPU) e int8; TeaCache; LoRA lightx2v "only 4 steps" o FusionX de 8 pasos | `--max_frame_num` por defecto 1000 cuadros (40 s); V2V "unlimited-length"; I2V bueno hasta ~1 min, después aumenta el desvío de color; 480p y 720p | [repo](https://github.com/MeiGen-AI/InfiniteTalk) |
| **MultiTalk** (MeiGen) | Conversación de 1–2 personas desde audios separados | ✅ Apache-2.0 | "480P video generation on a single RTX 4090" en modo de poca VRAM; TeaCache "approximately 2~3x"; lightx2v 4 pasos | Entrenado con 81 cuadros a 25 fps; "up to 201 frames" (~8 s), aunque la lista de funciones dice "up to 15 seconds" (**inconsistencia** del README); el código solo hace 480P en una GPU y 720P requiere varias | [repo](https://github.com/MeiGen-AI/MultiTalk) |
| **LongCat-Video-Avatar 1.6** (Meituan, 15-nov-2026) | Audio+texto o audio+imagen → video; continuación; **una o varias personas** | ✅ MIT (LICENSE del repo y tarjeta: pesos "released under the MIT License") | 8 pasos (4 con LoRA DMD + 4 con LoRA OPSD); FlashAttention 3 en Hopper; VRAM y tiempo **no publicados** | Videos de "exceeding 10 minutes"; v1.5 cambió Wav2Vec2 por Whisper-Large-v3 | [HF 1.6](https://huggingface.co/meituan-longcat/LongCat-Video-Avatar-1.6), [README](https://github.com/meituan-longcat/LongCat-Video) |
| **OmniAvatar** | Audio → cuerpo completo, LoRA sobre Wan2.1-T2V 1.3B/14B | ✅ Apache-2.0 (LICENSE.txt) | 14B en A800: **16.0 s/it con 36 GB**, 19.4 s/it con 21 GB, **22.1 s/it con 8 GB**; con 4 GPU + FSDP, 4.8 s/it; pasos recomendados 20–50 | 480p; `overlap_frame` 1 o 13 | [README](https://github.com/Omni-Avatar/OmniAvatar) |
| **StableAvatar** | Avatar de duración "infinita", base Wan2.1-1.3B | MIT **(nota previa)**; hoy no se pudo leer el LICENSE (404 en `main`) | **5 s de video 480×832 a 25 fps: ~18 GB y 3 min en una RTX 4090**; `sequential_cpu_offload` ≈ 3 GB (más lento) | 480×832, 832×480, 512×512; el VAE puede decodificar en CPU | [README](https://github.com/Francis-Rings/StableAvatar) |
| **EchoMimic V3** (Ant Group) | Medio cuerpo, multitarea, base Wan2.1-Fun 1.3B | ✅ Apache-2.0; "We claim no rights over your generated contents" | 12 GB (Gradio), 16 GB (ComfyUI); probado en A100 80G, RTX 4090D 24G y V100 16G; bajar `partial_video_length` a 81/65 para reducir VRAM | — | [README](https://github.com/antgroup/echomimic_v3) |
| **HunyuanVideo-Avatar** (Tencent) | Retrato, medio cuerpo y **cuerpo completo**; **diálogo de varios personajes** con Face-Aware Audio Adapter (máscara de cara por personaje); control de emoción | ⚠️ **Tencent Hunyuan Community License**. "Territory" = mundo **excepto la UE, el Reino Unido y Corea del Sur**. Licencia aparte si se superan 100 millones de MAU. Prohíbe usar el modelo **o sus salidas** para mejorar otros modelos de IA. Obliga a trasladar la Acceptable Use Policy a los usuarios | Mínimo 24 GB (704×768, 129 cuadros, "very slow"); recomendado 96 GB; ~10 GB con Wan2GP + TeaCache | — | [LICENSE](https://github.com/Tencent-Hunyuan/HunyuanVideo-Avatar/blob/main/LICENSE), [README](https://github.com/Tencent-Hunyuan/HunyuanVideo-Avatar) |
| **FantasyTalking** (AMAP) | Retrato parlante sobre Wan | ✅ Apache-2.0 | A100, 512×512, 81 cuadros: **15.5 s/it con 40 GB**, 32.8 s/it con 20 GB, 42.6 s/it con 5 GB | 81 cuadros | [README](https://github.com/Fantasy-AMAP/fantasy-talking) |
| **FantasyPortrait** (AMAP) | Animación de expresión de **varios retratos** desde video conductor (`infer_multi.sh`) | ✅ Apache-2.0; publica el dataset Multi-Expr | — | — | [README](https://github.com/Fantasy-AMAP/fantasy-portrait) |
| **MimicMotion** (Tencent) | Imagen + **secuencia de pose** → video de cuerpo (baile o caminata) | ✅ Apache-2.0 "except for the third-party components" listados en el LICENSE | **Demo de 35 s: 16 GB (4060 Ti), 20 min en RTX 4090**; U-Net de 16 cuadros: 8 GB, pero el VAE pide 16 GB (puede ir en CPU) | 72 cuadros a 576×1024 por ventana | [README](https://github.com/Tencent/MimicMotion) |
| **UniAnimate-DiT** (Alibaba) | Imagen + pose → video, sobre Wan2.1-14B | LICENSE no encontrado en raw (404). La API de GitHub no devolvió licencia: **sin verificar** | 480p: ~23 GB; 720p: ~36 GB. Con TeaCache: **~3 min por 5 s a 480p y ~13 min por 5 s a 720p en una A800** | 81 cuadros por clip | [README](https://github.com/ali-vilab/UniAnimate-DiT) |
| **Animate-X** (Ant Group) | Animación de personajes (incluidos no humanos) desde pose | ✅ Apache-2.0 | — | — | [README](https://github.com/antgroup/animate-x) |

**Cómo se asigna el audio a cada persona (verificado en código)**
- MultiTalk recibe un JSON con `cond_image`, `prompt`, `cond_audio: {person1, person2}`, `audio_type` y, opcionalmente, `bbox: {person1:[...], person2:[...]}` (cajas en píxeles de cada persona). — [multitalk_example_1.json](https://github.com/MeiGen-AI/MultiTalk/blob/main/examples/multitalk_example_1.json)
- En `generate_multitalk.py`, `audio_type='add'` **concatena** los audios: la persona 1 habla y luego la 2, con silencio en la pista del otro, es decir, turnos. `audio_type='para'` los usa **en paralelo**, simultáneos. Si una pista es `'None'`, se rellena con ceros: esa persona solo escucha. — [generate_multitalk.py](https://github.com/MeiGen-AI/MultiTalk/blob/main/generate_multitalk.py)
- InfiniteTalk usa el mismo esquema (`cond_audio.person1/person2`, `audio_type`) con su checkpoint `multi/infinitetalk.safetensors` y `--mode streaming`. — [multi_example_image.json](https://github.com/MeiGen-AI/InfiniteTalk/blob/main/examples/multi_example_image.json), [README](https://github.com/MeiGen-AI/InfiniteTalk)
- InfiniteTalk declara que "reduces hand/body distortions compared to MultiTalk" y que su lip sync es mejor que el de MultiTalk. — [README](https://github.com/MeiGen-AI/InfiniteTalk)
- La LoRA FusionX acelera, pero "exacerbates color shift over 1 minute and reduces ID preservation". Truco oficial para I2V de más de 1 min: convertir la imagen en video con traslación o zoom. — [README](https://github.com/MeiGen-AI/InfiniteTalk)
- Wan2GP v20 (17-nov-2026) integra LongCat Avatar 1.6 con "Infinite Sliding Windows" para videos de **una o dos personas** durante varios minutos, y KV Cache. — [Wan2GP README](https://github.com/deepbeepmeep/Wan2GP)

**Modelos "OmniHuman-class" abiertos**
- No encontré pesos abiertos de OmniHuman-1/1.5. ByteDance lo ofrece solo como servicio (Dreamina, BytePlus o fal; ver sección 2). — [BytePlus OmniHuman](https://www.byteplus.com/en/product/OmniHuman), [fal](https://fal.ai/models/fal-ai/bytedance/omnihuman/v1.5/llms.txt)

### Inferences
- **Gestos de manos:** OmniAvatar, StableAvatar, EchoMimic V3, InfiniteTalk, LongCat 1.6 y HunyuanVideo-Avatar los generan desde el audio cuando el encuadre muestra las manos (medio cuerpo). Ningún README verificado ofrece control explícito de "este gesto en esta palabra", como sí hace HeyGen Avatar 6 **(nota previa)**.
- **Caminar:** ningún modelo guiado por audio verificado promete caminata con desplazamiento. Lo realista es (a) grabar a la persona caminando y usar ese clip tal cual, o con Wan2.2-Animate "replacement" para cambiar ropa o identidad, o (b) Wan2.2-S2V con `--pose_video`, o MimicMotion/UniAnimate con una secuencia de pose de caminata. Luego se superpone el lip sync solo en los planos donde se ve la boca.
- **Velocidad (cálculo propio con datos publicados):** StableAvatar ≈ 36 s de cómputo por segundo de video en una 4090 (180 s / 5 s); MimicMotion ≈ 34 s/s en una 4090 (1200 s / 35 s); UniAnimate-DiT ≈ 36 s/s a 480p y ≈ 156 s/s a 720p en una A800. En OmniAvatar 14B, con 25 pasos a 16 s/it, un bloque de 81 cuadros (~3.2 s a 25 fps) costaría ~400 s, es decir ≈ 125 s/s en una A800. Supone 25 pasos y que cada iteración procesa un bloque de 81 cuadros; no está confirmado.
- Para un producto en Puerto Rico (territorio de EE. UU.) la exclusión territorial de Hunyuan no aplica directamente. Aun así, si AxiomAI vende a clientes o usuarios en la UE o el Reino Unido, o usa las salidas para entrenar su propio modelo, la licencia lo impide. Conviene evitarlo como base del producto.

### Gaps
- Tiempo real por clip de Wan2.2-S2V, Wan2.2-Animate, InfiniteTalk, MultiTalk y LongCat 1.6: solo aparece en gráficas de imagen que no pude leer.
- Licencia de UniAnimate-DiT (sin LICENSE en raw) y del LICENSE actual de StableAvatar (404 hoy; la nota previa decía MIT).
- Datos de entrenamiento de estos modelos y sus licencias (p. ej., HDTF o CelebV-HQ son no comerciales): ningún README lo aclara.
- No se verificó FantasyTalking 2 ni versiones de fines de 2026 de EchoMimic.

---

## 2. Plataformas comerciales: gestos, cuerpo, varios personajes, fondos y precio por API

### Takeaway
Los servicios con API por segundo verificados hoy son: **OmniHuman-1.5 en fal $0.16/s** (máscara para elegir quién habla), **Kling AI Avatar v2 Pro $0.115/s y Standard $0.0562/s** (fal), **Veo 3.1 $0.40/s, Fast $0.10–0.12/s y Lite $0.05–0.08/s** (Gemini API), y HeyGen Avatar IV $0.10/s **(nota previa)**. El control fino de gestos solo está documentado en HeyGen Avatar 6 (acción por prompt ligada a una palabra) **(nota previa)**. OmniHuman-1.5 usa un LLM multimodal para que los gestos sigan el significado del habla.

### Cited Findings
- **OmniHuman-1.5 (ByteDance):** según el resumen del paper, un MLLM genera una "structured textual representation of conditions" que guía un "Multimodal DiT", con un diseño "Pseudo Last Frame". Busca acciones "contextually and emotionally resonant" y declara extensibilidad a escenas "multi-person and non-human". El resumen no habla de cámara ni de duración. — [arXiv 2508.19209](https://arxiv.org/abs/2508.19209)
- **OmniHuman-1.5 en fal:** $0.16 por segundo según la duración del audio o video. Audio < 30 s a 1080p y < 60 s a 720p (la página dice que 720p es "faster and higher in quality"). Entradas: `image_url`, `audio_url`, `prompt` opcional, `mask_url` ("Only the person in the white area of the mask will speak") y `turbo_mode`. — [fal OmniHuman v1.5](https://fal.ai/models/fal-ai/bytedance/omnihuman/v1.5/llms.txt)
- **Kling AI Avatar v2 en fal:** Pro $0.115/s y Standard $0.0562/s. Entrada: imagen + audio + prompt. La página solo menciona "lip sync and facial motion for talking head content", sin gestos. — [fal Kling AI Avatar v2 Pro](https://fal.ai/models/fal-ai/kling-video/ai-avatar/v2/pro)
- **Veo 3.1 (Gemini API, de pago, con audio):**
  - Standard: $0.40/s a 720p y 1080p, $0.60/s a 4K.
  - Fast: $0.10/s (720p), $0.12/s (1080p), $0.30/s (4K).
  - Lite: $0.05/s (720p), $0.08/s (1080p).
  - Sin nivel gratuito. — [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing)
- **InfiniteTalk como API:** fal cobra $0.2/s (720p al doble), pero el endpoint figura como "no longer supported". El endpoint público de RunPod cobra $0.25 por video a 480p y $0.50 a 720p; no indica la duración máxima incluida. — [fal InfiniteTalk](https://fal.ai/models/fal-ai/infinitalk), [RunPod InfiniteTalk](https://docs.runpod.io/public-endpoints/models/infinitetalk.md)
- **HeyGen Avatar 6:** gestos por prompt ligados a palabras, podcasts con dos hablantes, nativo a 2K. **Synthesia Express-2:** cuerpo completo con Express-Animate y Express-Eval. **Runway Act-Two:** transfiere los gestos solo si el personaje es una imagen, hasta 30 s, $0.05/s por API. **Runway Characters:** gestos mientras habla y mientras escucha. Todo **(nota previa)** — [HeyGen Avatar 6](https://www.heygen.com/research/avatar-6-model), [Synthesia Express-2](https://www.synthesia.io/post/express-2-is-synthesias-next-chapter-for-full-body-expressive-ai-avatars), [Runway Help Act-Two](https://help.runwayml.com/hc/en-us/articles/42311337895827), [Runway API pricing](https://docs.dev.runwayml.com/guides/pricing/)

### Inferences
- Costo por clip de 10 s (cálculo propio): OmniHuman-1.5 ≈ $1.60; Kling Avatar Pro ≈ $1.15 y Standard ≈ $0.56; HeyGen Avatar IV ≈ $1.00 (nota previa); Veo 3.1 Fast a 720p ≈ $1.00 (Veo genera clips de 8 s: 8 s ≈ $0.80); Veo 3.1 Lite ≈ $0.50.
- Para escenas con dos personas que conversan en un set, los generadores generales con audio nativo (Veo 3.1) pueden producir el plano completo. El de OmniHuman, con su máscara, solo hace hablar a una persona por pasada. Lo práctico sería encadenar dos pasadas o dos planos.

### Gaps
- No verifiqué hoy: Captions Mirage (precio y API), Kling "Avatar 2.x" en la página oficial de Kling, el soporte de diálogo entre personajes e Ingredients de Veo 3.1 en la documentación de Google, ni Runway Aleph para cambiar el fondo o la cámara de un video existente. La página de precios de Gemini no describe capacidades.
- Avatares "walking/UGC" de HeyGen: no encontré documentación oficial en esta sesión.
- Precio de OmniHuman en BytePlus (página regional china, no leída).

---

## 3. Fondos y composición: segmentación, matting, reiluminación, profundidad, generación de fondos y fuentes con licencia

### Takeaway
Hay una cadena 100% comercial y viable en CPU: **MediaPipe** (Apache-2.0) o **BiRefNet** (MIT) para recortar, **Depth Anything V2 Small** (Apache-2.0) para la profundidad y el parallax, y ffmpeg para componer con sombra falsa y grano. Para el matting de video, la mejor herramienta clásica, **RobustVideoMatting**, es **GPL-3.0**: usable como proceso separado, pero con cuidado si se distribuye. **MatAnyone** es no comercial (S-Lab). La reiluminación comercial viable es **IC-Light** (código Apache-2.0, base SD1.5) o **Light-A-Video** (Apache-2.0, sobre Wan2.1-1.3B o CogVideoX-2B). **LBM** es CC BY-NC.

### Cited Findings
| Componente | Licencia leída | Datos útiles | Fuente |
|---|---|---|---|
| MediaPipe (segmentadores Selfie y Multiclass) | ✅ Apache-2.0 (LICENSE del repo) | Corre en CPU (TFLite) | [LICENSE](https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE) |
| BiRefNet | ✅ MIT | El README de IC-Light lo recomienda en lugar de RMBG para proyectos comerciales | [LICENSE](https://github.com/ZhengPeng7/BiRefNet/blob/main/LICENSE), [IC-Light README](https://github.com/lllyasviel/IC-Light) |
| BRIA RMBG 1.4 | ❌ "for non-commercial use" (según IC-Light) | — | [IC-Light README](https://github.com/lllyasviel/IC-Light) |
| SAM 2 | ✅ Apache-2.0 | — | [LICENSE](https://github.com/facebookresearch/sam2/blob/main/LICENSE) |
| RobustVideoMatting (ByteDance) | ⚠️ **GPL-3.0** ("re-released under GPL-3.0 license", 16-sep-2021) | Recurrente con memoria temporal. HD a 104 fps y 4K a 76 fps en GTX 1080 Ti; RTX 3090 FP16 HD a 172 fps. Exportable a ONNX, probado en ONNX Runtime con **CPU** y CUDA | [README](https://github.com/PeterL1n/RobustVideoMatting) |
| MatAnyone | ❌ NTU S-Lab License 1.0: "use for non-commercial purpose"; uso comercial previa consulta | — | [LICENSE](https://github.com/pq-yang/MatAnyone/blob/main/LICENSE) |
| IC-Light | ✅ Código Apache-2.0. Modelos `iclight_sd15_fc` (texto + primer plano) y modelo condicionado por fondo; base SD1.5 | La reiluminación es tan consistente que se puede fusionar en mapas de normales | [LICENSE](https://github.com/lllyasviel/IC-Light/blob/main/LICENSE), [README](https://github.com/lllyasviel/IC-Light) |
| Light-A-Video | ✅ Apache-2.0 | Reiluminación de video sin entrenamiento; usa IC-Light + AnimateDiff, o CogVideoX-2B, o **Wan2.1-T2V-1.3B** | [README](https://github.com/bcmi/Light-A-Video) |
| LBM (Jasper) | ❌ "Creative Commons BY-NC 4.0" | Reiluminación de objetos y **generación de sombras** en 1 paso | [README](https://github.com/gojasper/LBM) |
| Depth Anything V2 | ✅ **Small: Apache-2.0**; ❌ Base, Large y Giant: CC-BY-NC-4.0 | — | [README](https://github.com/DepthAnything/Depth-Anything-V2) |
| Wan2.2-Animate replacement | ✅ Apache-2.0; incluye una LoRA de reiluminación para integrar al personaje en la escena del video | — | [HF](https://huggingface.co/Wan-AI/Wan2.2-Animate-14B) |
| Z-Image, Qwen-Image, FLUX.1 schnell | ✅ Apache-2.0 **(nota previa)**. FLUX dev: no comercial **(nota previa)** | — | [componentes.md (nota previa)](https://github.com/Tongyi-MAI/Z-Image) |
| Pexels | ✅ Uso comercial dentro de una obra nueva. ❌ No se puede usar para un servicio competidor ni para machine learning **(nota previa)** | — | [Pexels ToS](https://pexels.com/terms-of-service) |

### Inferences
- **Viable en CPU (2 núcleos):** MediaPipe Selfie/Multiclass, BiRefNet en ONNX a baja resolución (lento pero factible por cuadro clave), RVM en ONNX/CPU (el README dice que funciona; no publica fps en CPU), Depth Anything V2 Small, y composición, sombra de contacto (elipse difusa bajo los pies o el mismo alfa desplazado y desenfocado), igualación de color (histograma o LUT), grano y desenfoque de fondo con ffmpeg. IC-Light, Light-A-Video y Wan Animate necesitan GPU.
- **Parallax barato:** con el mapa de profundidad del fondo (DA-V2 Small) se puede hacer un "2.5D push-in": dividir el fondo en capas y moverlas a distinta velocidad mientras el avatar recortado se mueve con la capa del sujeto. Es la técnica clásica de motion graphics; no se encontró una herramienta abierta específica en esta sesión.
- **RVM bajo GPL-3.0:** ejecutarlo en el servidor como herramienta separada, sin distribuir binarios a clientes, no activa en principio la obligación de publicar el código de AxiomAI. Si se empaqueta en una app que se distribuye, sí. Es una lectura general de la GPL, no asesoría legal.

### Gaps
- No leí la tarjeta de HF de los pesos de IC-Light ni la licencia de la base SD1.5 que usa (CreativeML OpenRAIL-M, por conocimiento previo, sin verificar hoy).
- No hay fps publicados en CPU para BiRefNet ni para RVM.
- No verifiqué hoy la licencia de los modelos `.tflite` del Multiclass segmenter (la tarjeta del modelo puede diferir del LICENSE del repo).

---

## 4. Interacción entre avatares: dos personas en cuadro, plano y contraplano, turnos, mirada

### Takeaway
Hay dos estrategias. (1) **Plano de conjunto generado en una pasada** con MultiTalk, InfiniteTalk multi o LongCat 1.6: una imagen con dos personas, un audio por persona, `bbox` para ligar cada audio a cada cuerpo y `audio_type='add'` para turnos o `'para'` para habla simultánea. (2) **Plano y contraplano editado:** generar cada personaje por separado, con un solo hablante y clips de "escucha" con audio en silencio, y montarlos según el guion. La segunda es más barata, más robusta y permite reutilizar los clips de escucha.

### Cited Findings
- Ligar audio y persona: JSON con `cond_audio.person1/person2` y `bbox.person1/person2` (en el ejemplo, dos cajas izquierda y derecha en una imagen de un coche). — [MultiTalk example 1](https://github.com/MeiGen-AI/MultiTalk/blob/main/examples/multitalk_example_1.json)
- Turnos: con `'add'`, el audio 1 va seguido de silencio para la persona 2 y viceversa, y la mezcla final es la suma de ambos. Con `'para'`, las pistas son simultáneas. Si un audio es `'None'`, se rellena con ceros: la persona solo escucha. — [generate_multitalk.py](https://github.com/MeiGen-AI/MultiTalk/blob/main/generate_multitalk.py)
- El prompt describe la mirada y la relación ("his gaze fixed on the woman beside him", "medium shot from a slightly angled perspective"). La dirección de la mirada se controla por texto, no con un parámetro. — [MultiTalk example 1](https://github.com/MeiGen-AI/MultiTalk/blob/main/examples/multitalk_example_1.json)
- HunyuanVideo-Avatar aísla a cada hablante con una máscara facial latente (Face-Aware Audio Adapter) para inyectar audio independiente por personaje. — [README](https://github.com/Tencent-Hunyuan/HunyuanVideo-Avatar)
- OmniHuman-1.5 en fal usa `mask_url`: solo habla la persona dentro de la zona blanca de la máscara. — [fal](https://fal.ai/models/fal-ai/bytedance/omnihuman/v1.5/llms.txt)
- LongCat 1.6 en Wan2GP: videos de una o dos personas, de varios minutos. — [Wan2GP README](https://github.com/deepbeepmeep/Wan2GP)
- Runway Characters genera gestos y lip sync mientras habla **y mientras escucha** **(nota previa)**. — [Runway Docs](https://docs.dev.runwayml.com/characters/)

### Inferences
- **Pipeline de guion a escena (diseño propuesto):**
  1. El LLM produce un guion con turnos `[{speaker, text, emotion, shot}]`.
  2. Se genera el TTS por turno y se calculan los tiempos.
  3. Para el plano de conjunto, se construyen dos pistas de audio de la misma duración, con silencio donde no habla cada persona. Es lo mismo que hace `'add'`, pero generalizado a N turnos.
  4. Para plano y contraplano: por turno, un clip de quien habla; durante las réplicas largas, clips de reacción de quien escucha (asentir, mirar), generados una vez con audio en silencio y reutilizados.
  5. Montaje con ffmpeg, respetando la regla de los 180°: A mira a la derecha del cuadro y B a la izquierda. Para eso se graba o genera a cada persona con la cabeza girada ~15–30° hacia el lado de la otra.
- Los cortes en plano y contraplano ocultan los defectos acumulados de los videos largos y permiten clips de 3–8 s, la zona donde MultiTalk está entrenado (81 cuadros).
- Un plano de conjunto de dos personas requiere una imagen de partida con ambas en el mismo set. Se puede componer en CPU (dos recortes + fondo + sombras) y luego animar en GPU.

### Gaps
- No encontré herramientas abiertas que controlen la mirada (eye-line) con un parámetro en estos modelos; solo por prompt.
- No hay métricas publicadas de calidad de "escucha" (reacciones) en los modelos abiertos.

---

## 5. Recomendación práctica: qué hacer ya en CPU, qué necesita GPU y qué grabar

### Takeaway
En el CPU actual se puede hacer composición realista de **metraje grabado real**: recorte, fondo con licencia o generado por API barata, sombra, color, parallax 2.5D, plano y contraplano y redoblaje de boca con el pipeline existente. Para gestos y cuerpo generados hace falta GPU por uso. Los candidatos de menor costo con licencia limpia son **StableAvatar 1.3B** o **EchoMimic V3** en una RTX 4090 (~$0.09–0.13 por clip de 10 s), **InfiniteTalk/MultiTalk** en una 4090 o A100 para dos personas, y **Wan2.2-Animate o S2V** en una A100 80 GB o H100 para caminar o reemplazar. Todo requiere autorización del CEO con precios.

### Cited Findings
**Precios de GPU (RunPod, leídos hoy)**

| GPU | Pod / hora | Serverless / hora |
|---|---|---|
| RTX 4090 24 GB | $0.89 | $1.34 |
| RTX 5090 32 GB | $1.39 | $1.89 |
| RTX A6000 48 GB | $0.69 | $1.22 |
| L40S 48 GB | $1.09 | $1.89 |
| A100 80 GB | $2.09 (PCIe) / $2.19 (SXM) | $2.99 |
| H100 80 GB | $2.89 (PCIe) / $4.39 (SXM) | $5.89 |
| H200 | $5.29 | $6.99 |

— [RunPod pricing](https://www.runpod.io/pricing) (la página no separa Community Cloud)

- fal GPU por hora: H100 $4.50 de lista, "desde $2.49" **(nota previa)** — [fal pricing](https://fal.ai/pricing). Modal: L40S ~$1.95/h y H100 ~$3.95/h **(nota previa, no se pudo verificar hoy: proxy bloqueado)** — [Modal pricing](https://modal.com/pricing)
- Base de velocidad: StableAvatar, 5 s en 3 min en una 4090 con ~18 GB — [README](https://github.com/Francis-Rings/StableAvatar). UniAnimate-DiT, ~3 min por 5 s a 480p en una A800 — [README](https://github.com/ali-vilab/UniAnimate-DiT). MimicMotion, 35 s en 20 min en una 4090 — [README](https://github.com/Tencent/MimicMotion). OmniAvatar 14B, 16 s/it en una A800 — [README](https://github.com/Omni-Avatar/OmniAvatar).
- Requisitos de grabación de un servicio comercial que transfiere actuación: una persona, cara visible todo el tiempo, encuadre no más abierto que cintura, sin cortes **(nota previa)** — [Runway Help Act-Two](https://help.runwayml.com/hc/en-us/articles/42311337895827). HeyGen Avatar 6 pide 15–30 s de video de referencia **(nota previa)** — [HeyGen Avatar 6](https://www.heygen.com/models/heygen-avatar-6)

### Inferences
**Costo estimado por clip de 10 s, solo cómputo (cálculo propio, sin contar arranque en frío ni descarga de pesos, que en serverless puede sumar minutos)**

| Candidato | GPU | Cómputo estimado | Costo (Pod / Serverless) |
|---|---|---|---|
| StableAvatar 1.3B (480p) | RTX 4090 | ~6 min (36 s/s) | ≈ $0.09 / $0.13 |
| MimicMotion (pose → cuerpo, caminata) | RTX 4090 | ~5.7 min (34 s/s) | ≈ $0.08 / $0.13 |
| UniAnimate-DiT 480p (pose) | A100 80 GB (referencia A800) | ~6 min | ≈ $0.21 / $0.30 |
| OmniAvatar 14B (25 pasos, supuesto) | A100 80 GB | ~21 min | ≈ $0.73 / $1.05 |
| APIs comparables | — | — | OmniHuman-1.5 $1.60 · Kling Avatar Std $0.56 · Veo 3.1 Lite ~$0.50 · RunPod InfiniteTalk 480p $0.25/video (duración incluida desconocida) |

**Ahora en CPU, gratis**
- Recortar el metraje grabado con MediaPipe o BiRefNet, componer sobre fondos de Pexels o Wikimedia CC0 (o generados por API barata: Z-Image o FLUX schnell en fal a $0.003–0.005/MP, nota previa), con sombra de contacto, igualación de color, grano y parallax 2.5D con Depth Anything V2 Small.
- Montar plano y contraplano para diálogos con clips de habla y de escucha.
- El lip sync sigue en el pipeline actual (ver `ingenieria_avatares.md`).

**Con GPU por uso (requiere autorización con precios)**
1. Prueba de 1 hora en un Pod RTX 4090 ($0.89): StableAvatar y EchoMimic V3 con 3 clips de 10 s.
2. Prueba de 1 hora en un Pod A100 80 GB ($2.09): InfiniteTalk multi con dos personas y Wan2.2-Animate replacement para caminar.
3. Presupuesto total de prueba: ≈ $3–5.

**Qué grabar** (inferencia a partir de los requisitos de entrada de los modelos citados)
- Fondo liso y uniforme (verde o gris claro) sin sombras duras; luz suave de tres puntos; la misma luz que luego tendrá la escena; cámara fija a 1080p/25–30 fps en ambos formatos (horizontal y vertical) o 4K para recortar.
- Clips sin cortes:
  - (a) **Hablando** a cámara, 60–120 s, con gestos naturales a la altura del pecho y manos visibles.
  - (b) **Escuchando** 30–60 s: asentir, sonreír, parpadear, boca cerrada (para los contraplanos).
  - (c) **Mirando** 15–30° a izquierda y a derecha (para diálogos).
  - (d) **Caminando** hacia cámara y de lado, 10–20 s cada uno, cuerpo completo, con espacio en el encuadre (es el video conductor para Wan Animate, MimicMotion o UniAnimate).
  - (e) Cuerpo completo de pie sin moverse, 10 s.
  - (f) Una foto de referencia nítida a cuerpo completo.
- Ropa sin verde ni rayas finas.
- Consentimiento grabado de la persona, como hacen HeyGen y Synthesia (nota previa).

### Gaps
- No hay tiempos verificados en GPU para InfiniteTalk, MultiTalk, Wan2.2-S2V/Animate ni LongCat 1.6 por clip. Sus costos solo se pueden estimar tras una prueba real.
- No pude verificar hoy los precios de Modal.
- No encontré guías oficiales de grabación para entrenar o guiar los modelos abiertos; la lista de "qué grabar" es inferencia.
