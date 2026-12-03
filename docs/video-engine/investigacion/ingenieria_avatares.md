# Ingeniería de avatares parlantes: sincronía labial natural y rostro estable (estado a diciembre de 2026)

Fecha de consulta de **todas** las fuentes: **2026-12-02**. Estas notas complementan, sin repetir, `research_notes/Plataformas de video y componentes/plataformas_avatares.md`, `componentes.md` y `engine/docs/video-engine/AVATAR_NEURONAL.md`. Lo que ya está ahí lo marco como **(nota previa)**. Para MuseTalk, además de la documentación, **leí el código fuente** del repositorio oficial (clon de `TMElyralab/MuseTalk`, rama main). Esos hallazgos citan el archivo exacto en GitHub.

Bloqueos de red en esta sesión: `learn.microsoft.com` cargó solo en parte (sin la tabla de voces TTS); `pmc.ncbi.nlm.nih.gov` y `ebi.ac.uk` pidieron captcha o rechazaron la conexión; `gh` (API de GitHub) no tenía autenticación, así que **no pude listar los issues de MuseTalk**. Los hallazgos sobre fallas salen del código, del README y del informe técnico.

Pipeline de AxiomAI analizado: Kokoro → OpenVoice V2 → MuseTalk 1.5 en CPU sobre video real corto (Axira 5.6 s, Rolando 12 s), con MediaPipe y máscara de mandíbula propia con difuminado. Problemas observados: boca demasiado rápida o descoordinada; en las versiones viejas de fotos-visema, nariz deformada.

---

## 1. Plataformas comerciales: qué han explicado públicamente

### Takeaway
Ninguna plataforma comercial publica su arquitectura completa. Lo verificable apunta a dos familias. (a) **Modelos generalistas de difusión (DiT) foto+audio→video**, que generan movimiento de cabeza, parpadeo y gestos desde el audio: Synthesia Express-2, HeyGen Avatar IV/6, OmniHuman, EMO2 y Captions Mirage. (b) **Representaciones 3D por persona**: Tavus usa 3D Gaussian Splatting y VASA-3D mapea el latente de VASA-1 a FLAME+Gaussianos. Para clonar con metraje real, el patrón común es pedir un video con **una parte hablando y otra en silencio o escuchando** (Tavus: 1 min + 1 min). Sync.so es la excepción: su lipsync-2 **necesita** que la fuente ya hable, porque copia el estilo del hablante.

### Cited Findings

**Synthesia**
- EXPRESS-1 (blog del 22-abr-2024): predice "every movement and facial expression" alineado con el tiempo, la entonación y el énfasis del habla. Usa "large, pre-trained models as a backbone" combinados con difusión "to model complex multimodal distributions". El parpadeo y la mirada están ligados al habla. No publica métricas ni cuánto metraje pide. — [Synthesia: EXPRESS-1](https://www.synthesia.io/post/expressive-avatars-powered-by-synthesias-new-express1-model-are-here)
- Express-2: Express-Animate (movimiento desde audio, con movimiento y apariencia separados), Express-Eval (modelo tipo CLIP audio-movimiento que **elige el mejor candidato** de movimiento) y Express-Render (DiT 1080p/30 fps destilado a 2 pasos). Express-Voice usa ~800M+800M parámetros con el tokenizador RVQ de Descript. **(nota previa)** — [Synthesia: Express-2](https://www.synthesia.io/post/express-2-is-synthesias-next-chapter-for-full-body-expressive-ai-avatars)
- Consentimiento: video de consentimiento en vivo de la misma persona. El avatar personal se crea ahora desde una foto; el avatar desde video es "Legacy" y usa gestos en bucle. **(nota previa)** — [Synthesia Help](https://help.synthesia.io/en/articles/13603121-how-do-i-create-personal-avatars-from-photo)

**HeyGen**
- Avatar IV está "Built on a diffusion-inspired audio-to-expression engine". Analiza el tono, el ritmo y la emoción de la voz y genera movimiento de cabeza, pausas y microexpresiones desde **una sola imagen**. Tiene "Custom motion prompt" (doble costo). El 4K de la API es 1080p escalado. — [HeyGen Help: Avatar IV guide](https://help.heygen.com/en/articles/11269603-heygen-avatar-iv-complete-guide)
- Avatar 6 (17-nov-2026): foto más 15–30 s de video opcional como referencia de identidad. Consentimiento con código de un solo uso. Edición de video "hablado" que regenera solo las palabras editadas (LSE-C 7.67 frente a 6.25 del original; similitud facial 0.913; 34.4% de frames cambiados). **(nota previa)** — [HeyGen Research: Avatar 6](https://www.heygen.com/research/avatar-6-model)

**Tavus (Phoenix)**
- Evolución publicada: Phoenix-1 = NeRF; Phoenix-2 y 3 = 3D Gaussian Splatting; Phoenix-3 = "full face", 30 fps a 1080p; Phoenix-4 = 40 fps a 1080p, cabeza y hombros "down to individual blinks", más de 10 emociones y escucha activa. — [Tavus: Phoenix](https://tavus.io/model/phoenix)
- Phoenix-4: una **cabeza de difusión** convierte ruido en "coeficientes de movimiento" condicionados por audio y emoción, con classifier-free guidance; luego un decodificador renderiza la cara. Cita DiffPoseTalk (coeficientes FLAME) como referencia, pero dice controlar los Gaussianos "implícitamente": la descripción **no es del todo coherente**. Entrenado con "thousands of hours of human conversational data". — [Tavus: Phoenix](https://tavus.io/model/phoenix)
- Requisitos de entrenamiento de Phoenix-3 (hoy "legacy"): **una toma continua con 1 min hablando + 1 min quieto o escuchando**, mínimo 1080p y 25 fps, cara de al menos el 25% del cuadro, cámara a la altura de los ojos, máximo 750 MB. El usuario declara tener permiso sobre el contenido. — [Tavus docs: Phoenix-3 video requirements](https://docs.tavus.io/sections/faces/phoenix-3-video-requirements)

**D-ID**
- Express Avatars se entrenan con ~1 min de video y replican el movimiento de cabeza al hablar. Premium+ necesita "a few minutes", mueve manos y torso y funciona en tiempo real. No se revela la arquitectura. — [TechCrunch, 31-oct-2024](https://techcrunch.com/2024/10/31/d-id-launches-new-high-quality-avatars-capable-of-real-time-conversations)
- D-ID anunció "V4 Expressive Visual Agents" en marzo de 2026 (comunicado de prensa; no leí los detalles técnicos). — [PR Newswire](https://www.prnewswire.com/il/news-releases/d-id-launches-v4-expressive-visual-agents-for-real-time-llm-connected-interaction-at-enterprise-scale-302714463.html)

**Captions (Mirage)**
- Lo describen como "audio-to-video foundation model designed for avatar video". Entradas: imagen, texto y/o audio. Afirman que sincroniza oclusivas y "lip closures and releases", y que genera parpadeos, sacadas y mirada, además de eventos paralingüísticos (risa, tos). **No da arquitectura, datos ni benchmarks**: todo es autodeclarado. Hay un informe técnico en arXiv 2506.08279 que no leí. — [Captions: Seeing Voices](https://captions.ai/blog/seeing-voices), [arXiv 2506.08279](https://arxiv.org/abs/2506.08279v1)

**Runway Act-Two**
- Toma un video de actuación (una persona, cara visible, encuadre hasta la cintura, sin cortes) y lo transfiere a una imagen o un video del personaje. Tiene un control "facial expressiveness" (por defecto 3; más alto, más artefactos; más bajo, más consistencia). Acepta hasta 30 s, sale a 24 fps y 1280×720, y cuesta 5 créditos/s. Si el video del personaje es más corto, **se repite en "boomerang" (ida y vuelta)**. No describe cómo hace el lip sync. — [Runway Help: Act-Two](https://help.runwayml.com/hc/en-us/articles/42311337895827)

**sync.so (sync. labs)**
- lipsync-2 preserva el estilo del hablante, procesa trozos independientes de 2 s y sale a 512×512. **Requisito: el hablante debe mostrar movimiento de habla; los segmentos quietos no producen lip sync.** Cuesta $0.04–0.05/s.
- lipsync-2-pro añade superresolución por difusión (barba, dientes) y cuesta $0.067–0.083/s.
- sync-3 analiza toda la toma a la vez (sin bordes entre trozos), sale nativo a 4K, soporta perfiles y oclusiones, y puede abrir labios cerrados pero con un resultado "generic rather than style-matched". Cuesta $0.107–0.133/s. — [sync.so docs: models](https://sync.so/docs/models)

**ByteDance OmniHuman-1**
- DiT sobre el modelo de video "Seaweed" (MMDiT), con VAE causal 3D y flow matching.
- Entrenamiento "omni-conditions" en 3 etapas (texto → +audio → +pose) con ~18.7K horas de video. Solo ~13% pasa los filtros de lip sync y pose.
- **Identidad:** la imagen de referencia se codifica con el VAE y se empaqueta con los tokens de video en la self-attention, con el componente temporal del RoPE en cero. No hay red de referencia aparte.
- El audio (wav2vec) entra por cross-attention.
- Sync-C: 5.199 (CelebV-HQ) y 7.443 (CyberHost test).
- Sin código ni pesos publicados. — [arXiv 2502.01061](https://arxiv.org/html/2502.01061v3)

**Alibaba EMO2**
- Dos etapas: primero genera la **pose de las manos** desde el audio y luego un modelo de difusión sintetiza el video (cara y cuerpo) guiado por esas poses. Supera a CyberHost y Vlogger según los autores. No indica que haya código ni licencia publicados. — [arXiv 2501.10687](https://arxiv.org/abs/2501.10687)

**Microsoft VASA-1 / VASA-3D**
- VASA-1 separa la cara en volumen de apariencia 3D, código de identidad, pose 3D de cabeza y código de "dinámica facial". Un DiT de 8 capas genera **pose y dinámica facial juntas** desde Wav2Vec2, por ventanas deslizantes y con 50 pasos.
- Condiciones opcionales: dirección de la mirada, distancia de la cabeza y desplazamiento de emoción. **El parpadeo no tiene módulo aparte: está dentro del latente de dinámica facial.**
- Datos: ~500K clips (VoxCeleb2 + 3.5K sujetos internos). Sale a 512×512 y hasta 45 fps offline / 40 fps online, con ~170 ms de latencia en una RTX 4090.
- La pérdida cruzada de identidad subió la preservación de identidad de 0.72 a 0.80. Sin licencia ni código publicados. — [arXiv 2404.10667](https://arxiv.org/html/2404.10667v2)
- VASA-3D (NeurIPS 2025): toma el latente de VASA-1 y, con dos MLP, lo convierte en parámetros FLAME (expresión, ojos, mandíbula, cuello, rotación).
  - Los Gaussianos van atados a la malla, con residuos densos por Gaussiano.
  - Se ajusta **por persona a partir de una sola foto**, usando videos sintéticos que genera VASA-1 (~18 h en 4 A100).
  - Renderiza 512×512 a ~75 fps con ~65 ms en una RTX 4090. Sin código publicado. — [arXiv 2512.14677](https://arxiv.org/html/2512.14677v1)

### Inferences
- **Identidad estable (nariz y ojos):** quienes trabajan sobre metraje real (sync.so, HeyGen Digital Twin, el doblaje de Synthesia) solo regeneran la región de la boca y conservan el resto del píxel real. Los generalistas (OmniHuman, Avatar 6) inyectan la referencia en la atención en cada paso. Tavus y VASA-3D atan la apariencia a una estructura 3D (FLAME/Gaussianos), así que la nariz no se puede deformar porque es geometría fija. La deformación de nariz del motor viejo de fotos-visema es típica del warping 2D sin máscara; el motor actual ya la evita porque la máscara empieza debajo de la nariz (AVATAR_NEURONAL.md).
- **Movimiento de cabeza y parpadeo:** los sistemas modernos los **generan desde el audio** (VASA, Express-Animate, Avatar IV, Phoenix-4). Los sistemas "legacy" sobre video (Synthesia Personal Avatar desde video, Runway con personaje en video) **reproducen en bucle o boomerang el metraje real**, que es lo mismo que hace hoy AxiomAI con 5.6 s ida y vuelta.
- **Hay dos filosofías opuestas para la fuente:** sync.so quiere que la fuente **ya hable**, porque copia el estilo. MuseTalk y los inpainting de un cuadro sufren cuando la fuente habla (ver sección 2). Tavus pide ambas cosas: hablar y escuchar.

### Gaps
- Synthesia, HeyGen, D-ID y Captions no publican arquitectura detallada ni datos de entrenamiento. Todo lo de "difusión" es autodeclarado.
- No leí los informes técnicos completos de Mirage (arXiv 2506.08279), de Express-Video (synthesiaresearch.github.io) ni de D-ID V4.
- No encontré patentes ni ofertas de empleo relevantes en esta sesión (no se buscaron por falta de presupuesto de llamadas).
- Runway Characters: no se obtuvo documentación técnica.

---

## 2. Causas conocidas de fallas en MuseTalk / inpainting latente y cómo corregirlas

### Takeaway
El hallazgo más importante sale del **código**. En la inferencia, MuseTalk usa como referencia **el mismo cuadro fuente sin máscara**, con la boca original visible. En el entrenamiento, en cambio, las referencias se eligieron con **pose parecida y boca distinta** (IFS) y con márgenes aleatorios en el mentón (DMS), justamente para que el modelo no copiara la boca de la referencia. Por eso, si el video fuente ya está hablando (o se recorre ida y vuelta), el ritmo de esa boca se filtra a la salida y se suma al del audio: **boca "rápida" o descoordinada**. Otras causas probables son un desajuste de fps (el modelo se entrenó a 25 fps) y el jitter propio de generar cada cuadro por separado.

### Cited Findings

**Cómo funciona la referencia (verificado en el código)**
- `get_latents_for_unet(img)` codifica la imagen con media máscara (`half_mask=True`) y **la misma imagen completa** (`half_mask=False`) como referencia, y las concatena en canales (8 canales latentes). — [musetalk/models/vae.py](https://github.com/TMElyralab/MuseTalk/blob/main/musetalk/models/vae.py)
- El informe técnico confirma que en inferencia "only one frame at time t is needed": el mismo cuadro sirve de referencia de identidad y de fuente. Después se pega con *face parsing*. — [arXiv 2410.10122v3](https://arxiv.org/html/2410.10122v3)
- En el entrenamiento, *Informative Frame Sampling*:
  1. similitud de pose con los puntos del mentón;
  2. frames con labios internos **distintos**;
  3. la intersección de ambos, ordenada por similitud;
  4. top-k = 50% del video.
- El informe identifica "the leakage of lip movement information in training data pairs": el modelo puede copiar el movimiento labial de la referencia en vez de seguir al audio. *Dynamic Margin Sampling* añade márgenes aleatorios e independientes en el mentón para quitar esa pista. — [arXiv 2410.10122v3](https://arxiv.org/html/2410.10122v3)
- En el código de entrenamiento, el método por defecto es `'sample_method': 'pose_similarity_and_mouth_dissimilarity'` con `top_k_ratio 0.51`. — [musetalk/data/dataset.py](https://github.com/TMElyralab/MuseTalk/blob/main/musetalk/data/dataset.py), [musetalk/data/sample_method.py](https://github.com/TMElyralab/MuseTalk/blob/main/musetalk/data/sample_method.py)

**Apertura de boca: bbox_shift y la máscara**
- `bbox_shift` (solo v1.0): el límite superior de la máscara controla la apertura de la boca. Valores positivos (hacia abajo) la **aumentan** y negativos la **disminuyen**; el rango típico es de [-9, 9]. "Not an absolute rule". — [README](https://github.com/TMElyralab/MuseTalk/blob/main/README.md), [assets/BBOX_SHIFT.md](https://github.com/TMElyralab/MuseTalk/blob/main/assets/BBOX_SHIFT.md)
- Mecanismo: cuanto más se acerca el borde superior de la máscara a la boca (punto 30 de los 68 landmarks, la punta de la nariz), **más pesa el audio** en el movimiento labial. Si se aleja (punto 28), pesa más la apariencia. En los datos, el borde caía en los puntos 28/29/30 en un 15%/63%/22% de los casos. — [BBOX_SHIFT.md](https://github.com/TMElyralab/MuseTalk/blob/main/assets/BBOX_SHIFT.md)
- **En v1.5, `bbox_shift` está fijo en 0** ("v15 uses fixed bbox_shift"). Para v1.5 los parámetros son:
  - `extra_margin` (por defecto 10 px, se suma a y2 y alarga el recorte hacia el mentón);
  - `parsing_mode` (por defecto `'jaw'`);
  - `left_cheek_width` / `right_cheek_width` (90 cada uno);
  - `audio_padding_length_left/right` (2/2). — [scripts/inference.py](https://github.com/TMElyralab/MuseTalk/blob/main/scripts/inference.py)
- La mezcla final (`get_image`) usa `upper_boundary_ratio=0.5` y `expand=1.5`: solo se reemplaza la **mitad inferior** de la cara expandida, según la máscara de parsing. — [musetalk/utils/blending.py](https://github.com/TMElyralab/MuseTalk/blob/main/musetalk/utils/blending.py)

**Audio y fps (verificado en el código)**
- Whisper produce 50 vectores por segundo. Para cada cuadro, `audio_index = floor(frame_index × 50/fps)` y la ventana mide `2×(izq+der+1) = 10` vectores (≈200 ms). Se rellena con ceros al inicio (`padding × izq`) y al final. El número de cuadros es `floor(duración × fps)` con `fps = int(fps)`. — [musetalk/utils/audio_processor.py](https://github.com/TMElyralab/MuseTalk/blob/main/musetalk/utils/audio_processor.py)
- El README recomienda "input videos with 25fps, which is the same fps used during model training"; si no, conviene interpolar o convertir con ffmpeg. — [README](https://github.com/TMElyralab/MuseTalk/blob/main/README.md)

**Limitaciones declaradas por los autores**
- Resolución: la cara se procesa a 256×256; sugieren superresolución (GFPGAN).
- Identidad: no conserva bien el bigote ni la forma y el color de los labios.
- **Jitter**: "There exists some jitter as the current pipeline adopts single-frame generation." — [README, Limitations](https://github.com/TMElyralab/MuseTalk/blob/main/README.md)

**Métricas del informe (HDTF)**
- MuseTalk: FID 6.52, CSIM 0.86, LSE-C 6.53.
- LatentSync: FID 8.41, LSE-C 7.90.
- Wav2Lip: LSE-C 7.42.
- Ground truth: LSE-C 7.73.
- MuseTalk gana en calidad e identidad, pero **sincroniza peor** que LatentSync. — [arXiv 2410.10122v3](https://arxiv.org/html/2410.10122v3)
- Entrenamiento: SyncNet sobre 16 pares; la etapa 2 añade pérdida adversarial y de sync. El discriminador de labios recibe 64×128 sin redimensionar, porque redimensionar "degraded mouth shapes". — [arXiv 2410.10122v3](https://arxiv.org/html/2410.10122v3)

**Cómo lo resuelven otros**
- LatentSync 1.5 añadió una **capa temporal** para la consistencia temporal (con pérdida TREPA en el entrenamiento). LatentSync 1.6 se entrenó a **512×512** "to mitigate the blurriness problem". `guidance_scale` de 1.0 a 3.0: subirlo mejora la sincronía, pero puede distorsionar o dar jitter. — [LatentSync README](https://github.com/bytedance/LatentSync/blob/main/README.md)
- Sync.so lipsync-2 trabaja en trozos de 2 s (contexto temporal) y sync-3 analiza toda la toma. — [sync.so docs](https://sync.so/docs/models)
- Tavus pide 1 min quieto o escuchando además de 1 min hablando. — [Tavus docs](https://docs.tavus.io/sections/faces/phoenix-3-video-requirements)

**Restauración facial: licencias (verificadas en LICENSE)**
- **GFPGAN**: Apache-2.0 **excepto** componentes de terceros. El código de StyleGAN2 lleva la licencia NVIDIA, que solo permite uso "non-commercially", definido como "for research or evaluation purposes only". El código de DFDNet es CC BY-NC-SA 4.0. ⚠️ No es seguro para uso comercial sin revisión legal. — [GFPGAN LICENSE](https://github.com/TencentARC/GFPGAN/blob/master/LICENSE)
- **CodeFormer**: S-Lab License 1.0, solo "for non-commercial purpose". ❌ — [CodeFormer LICENSE](https://github.com/sczhou/CodeFormer/blob/master/LICENSE)

### Inferences
Estas son recomendaciones para el motor de AxiomAI; ninguna la documentan los autores tal cual.
1. **Referencia fija con la boca cerrada.** Cambiar en `musetalk_cpu.py` el segundo bloque de 4 canales: en vez del latente del mismo cuadro sin máscara, usar el latente de un **cuadro de referencia con la boca cerrada y pose parecida**. Se puede escoger con MediaPipe: distancia entre los labios internos mínima, y pose (yaw/pitch o contorno de mandíbula) más cercana al cuadro actual, dentro de un banco de 3–10 cuadros con la boca cerrada. Así se imita el IFS del entrenamiento y se corta la filtración del ritmo de la boca original. Ojo: en el entrenamiento la referencia tenía la boca **distinta**, no necesariamente cerrada; vale probar ambos.
2. **Filmar material "en reposo o escuchando"** (boca cerrada, cabeza viva, parpadeos naturales) de 1–5 min, a 25 fps nativos. Esto coincide con la práctica de Tavus y evita el ida-y-vuelta de 5.6 s, que invierte el movimiento de la boca y de la cabeza.
3. **Verificar los fps de punta a punta:** el `fps` que se pasa a `get_whisper_chunk` debe ser exactamente el del video de salida, en 25. Si la fuente está a 30 fps y se indexa a 25, o al revés, el audio y la boca se desfasan acumulativamente. Revisar también que el audio de Kokoro/OpenVoice esté a 16 kHz antes de Whisper (`librosa.load(sr=16000)` lo remuestrea).
4. **Postproceso temporal de la boca:** suavizar la apertura (por ejemplo con un filtro de 2–3 cuadros sobre la mezcla latente o en píxeles) y **forzar el cierre en los silencios** (detección de voz o energía < umbral → mezclar hacia el cuadro de referencia cerrado). Esto ataca el "jitter" y la "boca rápida".
5. **Ajustar la máscara:** con v1.5, `bbox_shift` no se usa, pero la idea vale para la máscara propia. Un borde superior **más cerca de la boca** da más peso al audio; más lejos, más apariencia. `extra_margin` alarga el recorte hacia el mentón; probar 5–20 px.
6. **Superresolución:** evitar GFPGAN y CodeFormer en producción comercial por sus licencias. La estrategia actual de "devolver la textura real" (mezcla por frecuencias) es la opción limpia.

### Gaps
- No pude leer los issues de GitHub de MuseTalk: la API sin autenticación falló, así que no hay citas de reportes de usuarios sobre fps, filtración o dientes.
- El informe dice que la referencia usa "upper half", mientras que el código pasa la imagen completa como referencia (`half_mask=False`). Leí el código de inferencia, que es el que corre. La discrepancia queda anotada.
- No hay mediciones públicas de cuánto mejora la sincronía al usar una referencia con la boca cerrada en MuseTalk. Hay que medirlo con las métricas de la sección 4.

---

## 3. Alternativas abiertas 2025–2026 (licencia, hardware, velocidad)

### Takeaway
Para **redoblar la boca sobre video real** (el caso de AxiomAI), el único rival directo con licencia Apache es **LatentSync 1.5/1.6**: sincroniza mejor que MuseTalk (LSE-C 7.90 frente a 6.53), pero exige GPU (8/18 GB) y su preprocesamiento usa InsightFace. Para **foto o video → avatar completo**, los modelos sobre Wan 2.1 (InfiniteTalk, MultiTalk, OmniAvatar, FantasyTalking, StableAvatar, EchoMimic V3) son Apache o MIT, pero todos son de GPU. **Ninguno es viable en CPU para producción**; lo más cercano es Ditto (ONNX/TensorRT, Apache, aunque trae detector de InsightFace). Descartar Sonic, Wav2Lip, Diff2Lip, CodeFormer y KeySync (sin LICENSE) para uso comercial.

### Cited Findings (licencias leídas en el LICENSE de cada repo el 2026-12-02)

| Modelo | Tipo | Licencia del código (LICENSE) | Requisitos y velocidad | Notas | Fuente |
|---|---|---|---|---|---|
| LatentSync 1.5/1.6 | Lip sync sobre video (difusión latente + SyncNet) | ✅ Apache-2.0 (la tarjeta de HF dice "openrail" **(nota previa)**) | Inferencia: **8 GB** (1.5) / **18 GB** (1.6) | 1.5: capa temporal; 1.6: 512 px. Alinea con **InsightFace** (no comercial). Publica `stable_syncnet.pt` (94% de exactitud) | [README](https://github.com/bytedance/LatentSync/blob/main/README.md) |
| Ditto (Ant Group) | Retrato parlante en tiempo real (espacio de movimiento tipo LivePortrait) | ✅ Apache-2.0 | TensorRT (Ampere+) y modelos **ONNX** generales | El paquete trae `insightface_det.onnx` y `landmark106` (InsightFace ⚠️) además de `face_mesh`/`blaze_face` | [README](https://github.com/antgroup/ditto-talkinghead/blob/main/README.md) |
| EchoMimic V2 / V3 | Medio cuerpo; V3 sobre Wan2.1-Fun 1.3B | ✅ Apache-2.0 | V3: 12 GB **(nota previa)** | — | [v2](https://github.com/antgroup/echomimic_v2), [v3](https://github.com/antgroup/echomimic_v3) |
| InfiniteTalk (MeiGen) | Doblaje video→video y video largo | ✅ Apache-2.0 | Wan2.1-I2V-14B-480P; modo de "very low VRAM"; integrado en Wan2GP | — | [repo](https://github.com/MeiGen-AI/InfiniteTalk) |
| MultiTalk (MeiGen) | Varios hablantes | ✅ Apache-2.0 | Base Wan 14B | — | [repo](https://github.com/MeiGen-AI/MultiTalk) |
| OmniAvatar | Cuerpo completo desde audio | ✅ Apache-2.0 | LoRA sobre Wan2.1-T2V **1.3B** o **14B** | — | [repo](https://github.com/Omni-Avatar/OmniAvatar) |
| FantasyTalking (AMAP) | Retrato | ✅ Apache-2.0 | Base Wan2.1-I2V-14B-720P | — | [repo](https://github.com/Fantasy-AMAP/fantasy-talking) |
| StableAvatar | Video de duración infinita | ✅ MIT | Wan2.1-Fun 1.3B; 512×512 / 480×832 | — | [repo](https://github.com/Francis-Rings/StableAvatar) |
| Hallo3 (Fudan) | Retrato | ⚠️ MIT el código, pero es derivado de **CogVideoX-5B** y debe cumplir su licencia; usa InsightFace | GPU H100 **(nota previa)** | — | [README](https://github.com/fudan-generative-vision/hallo3) |
| MEMO | Retrato con memoria | ✅ Apache-2.0 | **~1 s/cuadro en H100, ~2 s/cuadro en RTX 4090** (30 fps, 20 pasos) | Entrenado con HDTF, VFHQ, CelebV-HQ y MultiTalk (atención a las licencias de los datos) | [README](https://github.com/memoavatar/memo) |
| JoyVASA | Audio → movimiento (difusión) + render de LivePortrait | ✅ MIT | Probado en RTX 4060 Laptop de 8 GB | Usa InsightFace (vía LivePortrait) | [README](https://github.com/jdh-algo/JoyVASA) |
| LivePortrait | Animación desde foto | ✅ MIT | GPU recomendada; CPU lento **(nota previa)** | Cambiar InsightFace por MediaPipe **(nota previa)** | [repo](https://github.com/KwaiVGI/LivePortrait) |
| SadTalker | Foto → coeficientes 3DMM (ExpNet + **PoseVAE**) | ⚠️ Apache-2.0 "except for the third-party components" | GPU/CPU (lento) | Tiene modo `--still` y referencias de parpadeo y pose | [LICENSE](https://github.com/OpenTalker/SadTalker/blob/main/LICENSE), [README](https://github.com/OpenTalker/SadTalker) |
| KeySync | Lip sync por keyframes | ❌/❓ **Sin archivo LICENSE** en el repo (todos los derechos reservados por defecto) | — | — | [repo](https://github.com/antonibigata/keysync) |
| Sonic | Retrato | ❌ CC BY-NC-SA 4.0 | — | — | [LICENSE](https://github.com/jixiaozhong/Sonic/blob/main/LICENSE) |
| Wav2Lip | Lip sync | ❌ Sin LICENSE; el README dice: "any form of commercial use is strictly prohibited" (entrenado con LRS2) | — | — | [README](https://github.com/Rudrabha/Wav2Lip) |
| Diff2Lip | Lip sync por difusión | ❌ CC BY-NC 4.0 | — | — | [LICENSE.md](https://github.com/soumik-kanad/diff2lip) |
| MuseTalk 1.5 (en uso) | Inpainting latente de un paso | ✅ MIT; "model… available for any purpose, even commercially", pero los pesos se entrenaron con HDTF y piden consultar a sus dueños | 30 fps+ en V100; en CPU, 1.2–2.6 s/cuadro en la máquina de AxiomAI **(nota previa)** | — | [README](https://github.com/TMElyralab/MuseTalk/blob/main/README.md) |

### Inferences
- **Opción realista con GPU de alquiler:** LatentSync 1.6 con la alineación de InsightFace cambiada por MediaPipe, aprovechando la capa temporal y los 512 px. Mantiene la arquitectura "redoblar la boca sobre metraje real" (identidad perfecta fuera de la boca) y sincroniza mejor según el propio informe de MuseTalk.
- **Para generar movimiento de cabeza y gestos** (en vez de reproducir en bucle 5–12 s de video): InfiniteTalk o OmniAvatar 1.3B / StableAvatar 1.3B son los candidatos más baratos en VRAM con licencia limpia. Hay que revisar la licencia de los **datos** de entrenamiento: sus licencias de código no la cubren.
- **CPU:** solo MuseTalk está probado en CPU en el motor de AxiomAI. Ditto ofrece ONNX y podría correr en CPU, pero no lo verifiqué; habría que cambiar su detector de InsightFace.

### Gaps
- No verifiqué las licencias de los **pesos** en Hugging Face (campo `license`) de cada modelo; solo leí el LICENSE de los repos.
- Velocidad en CPU de Ditto, LatentSync o EchoMimic: sin datos públicos encontrados.
- Licencia de los datos de entrenamiento (HDTF, VFHQ, CelebV-HQ) para comercializar los pesos: sin resolver (igual que la nota previa de MuseTalk).

---

## 4. Evaluación: métricas de sincronía labial

### Takeaway
El estándar es **LSE-D (más bajo es mejor) y LSE-C (más alto es mejor)** con el SyncNet preentrenado de Chung y Zisserman. El código de `syncnet_python` es MIT, corre en CPU y también estima el **desfase AV** en cuadros. Como referencia, la grabación real de HDTF da LSE-C 7.73 y MuseTalk 6.53. LMD (distancia entre landmarks de labios) se critica porque los landmarks fallan en caras generadas. Para iterar rápido en CPU, conviene complementarlas con métricas propias de MediaPipe.

### Cited Findings
- Wav2Lip definió LSE-D ("A lower LSE-D denotes a higher audio-visual match") y LSE-C ("Higher the confidence, the better the audio-video correlation") usando el SyncNet preentrenado. Sobre LMD: "lip landmarks can be quite inaccurate on generated faces". — [arXiv 2008.10010](https://arxiv.org/pdf/2008.10010)
- `syncnet_python`: licencia MIT ("Copyright (c) 2016-present Joon Son Chung"). Detecta CUDA y si no la encuentra usa CPU. El demo reporta "AV offset", lo que sirve para eliminar desfases entre audio y video. — [LICENSE.md](https://github.com/joonson/syncnet_python/blob/master/LICENSE.md), [README](https://github.com/joonson/syncnet_python)
- LatentSync publica su propio SyncNet (`stable_syncnet.pt`, 94% de exactitud en VoxCeleb2 y HDTF), pero advierte que hay que preprocesar los datos con **su** pipeline (transformación afín y ajuste audiovisual) antes de evaluar. — [LatentSync README](https://github.com/bytedance/LatentSync/blob/main/README.md)
- Valores de referencia en HDTF (LSE-C): ground truth 7.73, LatentSync 7.90, Wav2Lip 7.42, MuseTalk 6.53, SyncLab 6.37. — [arXiv 2410.10122v3](https://arxiv.org/html/2410.10122v3)
- HeyGen usa LSE-C para validar su edición de video hablado (7.67). **(nota previa)** — [HeyGen Avatar 6](https://www.heygen.com/research/avatar-6-model)
- VASA-1 añade CAPP (alineación audio-pose tipo CLIP) y ΔP (intensidad del cambio de pose entre cuadros). — [arXiv 2404.10667](https://arxiv.org/html/2404.10667v2)

### Inferences
Métricas propias con MediaPipe, baratas y en CPU; son propuestas, no estándares.
- **Apertura vs. envolvente de audio:** apertura = distancia entre los labios internos (puntos 13 y 14) dividida por la distancia interocular. Envolvente = energía RMS del audio a 25 fps, suavizada. Calcular la correlación cruzada en ±10 cuadros: el **lag** del pico indica el desfase (ideal 0 a +1 cuadro, con la boca un poco adelantada) y el valor del pico indica la coordinación.
- **Cierre en pausas:** porcentaje de cuadros con apertura menor que un umbral durante los silencios (detección de voz). Una boca que se mueve en los silencios es el síntoma de la filtración de la fuente.
- **Velocidad de la boca:** número de picos de apertura por segundo frente a sílabas por segundo del audio (por picos de energía). Si la boca tiene más picos que sílabas, eso es la "boca rápida".
- **Deriva de la nariz:** desplazamiento de los puntos de la nariz (1, 4, 197) respecto a la línea de los ojos, comparado con el video fuente. Debe ser ≈0 si la máscara no toca la nariz.
- Usar `syncnet_python` (MIT) como verificación final. Los pesos de SyncNet se entrenaron con datos de la BBC (LRS); **su licencia de pesos no está verificada**, así que usarlos solo para evaluación interna.

### Gaps
- No verifiqué la fórmula exacta de LSE-C (mediana menos mínimo de la distancia en ±15 cuadros, según el SyncNet original); Wav2Lip remite al paper de SyncNet.
- No verifiqué la licencia de los pesos de SyncNet ni los términos de LRS2/LRS3.

---

## 5. Movimiento natural de cabeza y parpadeos

### Takeaway
Los sistemas punteros **generan la pose de la cabeza y el parpadeo junto con la boca, desde el audio** (VASA-1: un DiT para pose + dinámica facial; SadTalker: PoseVAE; Phoenix-4: cabeza de difusión). Los sistemas sobre metraje reproducen el video real en bucle o boomerang. En la conversación, los parpadeos largos (~400+ ms) del que escucha funcionan como señal comunicativa; los cortos duran ~200 ms.

### Cited Findings
- VASA-1: la pose de cabeza y la dinámica facial (incluido el parpadeo) se modelan **conjuntamente** con un DiT condicionado por audio. El parpadeo no tiene módulo separado. — [arXiv 2404.10667](https://arxiv.org/html/2404.10667v2)
- SadTalker: ExpNet (expresión desde audio) y **PoseVAE** (pose de cabeza desde audio) generan coeficientes 3DMM. Hay checkpoints separados `auido2exp` y `auido2pose`, y el modo `--still` congela el movimiento. — [SadTalker README](https://github.com/OpenTalker/SadTalker), [CVPR 2023](https://openaccess.thecvf.com/content/CVPR2023/html/Zhang_SadTalker_Learning_Realistic_3D_Motion_Coefficients_for_Stylized_Audio-Driven_Single_CVPR_2023_paper.html)
- Synthesia Express-Animate genera movimiento desde el audio y Express-Eval elige el mejor candidato **(nota previa)**. Runway Act-Two repite el video del personaje en "boomerang" si es más corto. — [Synthesia](https://www.synthesia.io/post/express-2-is-synthesias-next-chapter-for-full-body-expressive-ai-avatars), [Runway Help](https://help.runwayml.com/hc/en-us/articles/42311337895827)
- Parpadeos (Hömke, Holler y Levinson 2018, PLoS ONE 13(12): e0208030):
  - en el experimento, los parpadeos cortos duraron 208 ms y los largos 607 ms;
  - en el corpus, los parpadeos largos del oyente se definen con un umbral de 410 ms (el 25% más largo);
  - los oyentes parpadean sobre todo en los "huecos de retroalimentación" al final de las unidades del hablante, y los largos suelen ir con asentimientos;
  - después de asentir con parpadeo largo, los hablantes dieron respuestas ~2.9 s más cortas;
  - el artículo cita a Doughty: la tasa de parpadeo es **máxima durante la conversación** frente a la lectura;
  - ~13,500 parpadeos al día. — [Hömke et al. 2018 (PDF)](https://pure.mpg.de/pubman/item/item_3008949_7/component/file_3014649/Hoemke_Holler_Levinson_2018_Eye%20blinks.pdf)

### Inferences
- Para AxiomAI, lo más barato es **filmar 1–5 min de material en reposo** con parpadeos y micro-movimientos naturales, y **segmentarlo en clips** que se encadenen sin ida y vuelta, escogiendo transiciones con pose parecida. Generar la pose desde el audio (PoseVAE o el DiT de VASA) es el paso siguiente, pero exige render neuronal (LivePortrait o Ditto) y GPU.
- Sincronizar parpadeos y asentimientos con las pausas del audio de Kokoro (en los finales de frase) imitaría la regla conversacional de Hömke.

### Gaps
- No pude verificar en una fuente primaria la tasa de **15–20 parpadeos/min en reposo** ni la de conversación: PubMed y PMC pidieron captcha. La fuente candidata es Bentivoglio et al. 1997, "Analysis of blink rate patterns in normal subjects" ([PubMed 9399231](https://pubmed.ncbi.nlm.nih.gov/9399231/)), **sin leer**. La duración de 100–400 ms tampoco está verificada como rango; solo los 208/607 ms del experimento y el umbral de 410 ms de Hömke.

---

## 6. TTS en español de Puerto Rico (es-PR)

### Takeaway
**Solo Azure** tiene evidencia de voces es-PR con nombre (`es-PR-KarinaNeural`, `es-PR-VictorNeural`), y esa lista viene de terceros **(nota previa)**. Hoy Microsoft confirmó oficialmente es-PR **para reconocimiento de voz** (STT), pero la tabla oficial de voces TTS no cargó. **Amazon Polly no tiene es-PR** (verificado oficialmente). En el fragmento de la lista de Google que cargó solo aparecen es-ES y es-US. ElevenLabs tiene voces de la comunidad etiquetadas "Puerto Rican", sin verificar **(nota previa)**.

### Cited Findings
- Azure (página oficial "Language support"): la fila de speech-to-text dice `es-PR | Spanish (Puerto Rico)`, con transcripción en tiempo real, refinamiento monolingüe y batch; también figura en fast transcription. La tabla TTS no estaba en el contenido recuperado. — [Microsoft Learn: Language support](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support?tabs=tts)
- Voces Azure TTS es-PR (fuente de terceros): `es-PR-KarinaNeural` (F) y `es-PR-VictorNeural` (M). **(nota previa)** — [json2video Karina](https://json2video.com/ai-voices/azure/voices/es-pr-karinaneural/), [json2video Victor](https://json2video.com/ai-voices/azure/voices/es-pr-victorneural/)
- Amazon Polly (lista oficial): español solo en `es-ES` (Conchita, Lucia, Alba, Enrique, Sergio, Raúl), `es-MX` (Mia, Andrés) y `es-US` (Lupe, Penélope, Miguel, Pedro, Carlos). **No hay es-PR.** — [AWS Polly: Available voices](https://docs.aws.amazon.com/polly/latest/dg/available-voices.html)
- Google Cloud TTS (lista oficial, leída parcialmente, caracteres 380K–480K de 564K): en ese fragmento aparecen `es-ES` y `es-US`; no aparecen es-MX ni es-PR. **No se puede descartar del todo** porque la página no se leyó completa. — [Google Cloud TTS voices](https://docs.cloud.google.com/text-to-speech/docs/list-voices-and-types)
- HeyGen lista "Puerto Rico" entre sus 23 variantes de español para traducción. Synthesia no nombra Puerto Rico entre sus acentos. **(nota previa)** — [plataformas_avatares.md](../Plataformas%20de%20video%20y%20componentes/plataformas_avatares.md)

### Inferences
- Para un acento boricua real, la vía más sólida sigue siendo **clonar la voz** de una persona puertorriqueña (OpenVoice V2 sobre Kokoro, ya en el motor). Probar Azure es-PR como alternativa comercial, con validación de oyentes puertorriqueños.
- Para lip sync, el idioma importa poco en MuseTalk, porque Whisper es multilingüe y el modelo es independiente de los fonemas. Pero la velocidad del habla de Kokoro (ritmo silábico alto del español) aumenta el número de aperturas por segundo. Conviene medir "boca rápida" contra sílabas/s (sección 4) antes de culpar al modelo.

### Gaps
- Tabla oficial de voces TTS es-PR de Azure: no cargó (contenido truncado o bloqueado).
- Lista completa de Google Cloud TTS: no leída entera.
- ElevenLabs: no hay lista oficial de acentos es-PR; solo voces de la comunidad etiquetadas por quien las sube.
