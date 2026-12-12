# Ruta de aprendizaje de Claude: avatares 3D, video de avatares y animación con IA

Creada el 12-dic-2026 a pedido de Rolando. **Es para que Claude aprenda**, no para Rolando.

**Cómo "aprende" Claude, dicho con honestidad:** leer no cambia sus parámetros y no guarda nada entre conversaciones por su cuenta. Lo que persiste:
1. Estos documentos, en `docs/avatar-engine/`.
2. La skill `axiomai-avatar-engineering` (si Rolando la guarda), que se carga sola al trabajar en avatares.
3. El código probado del repositorio.

Cada sesión de trabajo con avatares empieza leyendo esta ruta, `REGISTRO` (abajo) y el documento del área que toca.

Niveles: **Aplicado** (usado en el proyecto con resultado medido) · **Estudiado** (fuentes leídas, sin prueba propia) · **Pendiente**.

## Mapa de competencias, por dependencias

### Núcleo: lo necesario para producir buenos videos de Axira

| # | Área | Estado (12-dic-2026) | Documento |
|---|---|---|---|
| 1 | Movimiento y actuación al hablar (12 principios, conducta en conversación) | Aplicado en parte (parpadeo real, asentimientos, cejas en preguntas). Lección 1 de hoy, abajo | `HUMAN_BEHAVIOR.md` |
| 2 | Habla visible: fonética, visemas, coarticulación, español de PR | Aplicado (cierres p/b/m, verificación con tiempos de palabra). Lección 2 de hoy | `HABLA_VISIBLE_ES_PR.md`, `BARBAS_Y_CIERRES.md`, `LIP_SYNC.md` |
| 3 | Voz y audio (grabación, alineación forzada, prosodia, volumen) | Aplicado (voz clonada de Axira en Telnyx; fix_av_offset). Pendiente: alineador fonético MFA en español | `docs/axira-avatar/VOZ_NATURAL.md` |
| 4 | Control de calidad reproducible | Aplicado (`audit.py --gate`, SyncNet, primeros planos, tabla de fallos) | `TEST_RESULTS.md`, `QA_V6_RESPUESTA.md` |
| 5 | Imagen e identidad con IA (difusión, semillas, img2img, inpainting, hojas de identidad, LoRA) | Aplicado sin LoRA (Axira 2.0, Reyes, robot) | `docs/video-engine/ESCENAS.md` |
| 6 | Video de avatar con IA (foto a video, audio a cara, video generativo) | Aplicado (LivePortrait, MuseTalk, LatentSync, Wan2.2-S2V en GPU) | `LIP_SYNC.md`, `MODEL_COMPARISON.md` |
| 7 | Avatar interactivo en tiempo real (voz a texto, LLM, texto a voz, cara; turnos, latencia) | Estudiado. Lección 3 (turnos y presupuesto de tiempo). Respuestas grabadas en QA; cara en vivo pendiente (FlashHead) | `CONVERSACION_EN_VIVO.md`, `MODEL_COMPARISON.md` |

### Especialidades: profundizar después

| # | Área | Estado | Por qué después |
|---|---|---|---|
| 8 | Anatomía y biomecánica corporal (centro de gravedad, apoyo, locomoción) | Pendiente | Hace falta cuando Axira camine de verdad |
| 9 | Personajes 3D (modelado, topología, UV, PBR, piel con dispersión subsuperficial) | Estudiado. Blender 5.3 funciona en el servidor (`bpy`) | Solo si se elige el camino 3D para Axira |
| 10 | Rigging y deformación (FK/IK, pesos, blendshapes, formas correctivas, FACS, retargeting) | Pendiente | Depende de 9 |
| 11 | Cuerpo y captura de movimiento (curvas, ciclos, mocap, limpieza, pies sin patinar) | Pendiente | Depende de 8 y 10 |
| 12 | Cabello, ropa y simulación (curvas, dinámica, colisiones, viento) | Prueba mínima hecha (barba de fibras con viento 0/3/12/40 en Blender) | Depende de 9 |
| 13 | Dirección y producción (guion, storyboard, cámara, luz, color, códecs) | Aplicado en parte (Video Studio) | Se profundiza con el video comercial |
| 14 | Otros tipos (2D, motion graphics, procedural, VFX) | Pendiente | Útil para comerciales, no para Axira |
| 15 | Entrenar y adaptar modelos (datasets, LoRA, sobreajuste, Audio2Face training) | Pendiente | Cuando el material de Axira sea suficiente |

## Decisiones de herramientas (verificadas el 12-dic-2026)

| Herramienta | Qué es | Condiciones verificadas | Uso en AxiomAI |
|---|---|---|---|
| Blender 5.x | 3D completo, gratis | 5.0 (18-nov-2025) mejoró llaves de forma (shape keys) y dibujo de curvas de pelo; 5.1 el 17-mar-2026 | Camino 3D y física (pelo, ropa, viento) |
| MetaHuman (Epic) | Humanos digitales 3D | Gratis con licencia de Unreal para quien facture menos de USD 1 millón; desde UE 5.6 se puede usar en otros programas como Blender y Maya | Opción si Axira pasa a 3D realista |
| NVIDIA Audio2Face-3D | Audio a animación facial 3D (piel, lengua, quijada, ojos) | SDK con licencia MIT, framework de entrenamiento Apache, modelos con NVIDIA Open Model License (uso comercial); pensado para GPU NVIDIA | Cara 3D desde la voz de Axira |
| TalkingHead (JS) | Avatar 3D con sincronía labial en el navegador | MIT; GLB y animaciones FBX de Mixamo | Axira en vivo a $0 por minuto |
| Mixamo | Esqueleto automático y animaciones | Gratis, uso comercial; solo humanoides; no redistribuir sus archivos crudos | Caminatas y gestos base |
| Wan2.2-S2V | Video generativo desde imagen + audio + texto | Publicado 26-ago-2025; 480p/720p; GPU | Planos cinematográficos de Axira |
| Montreal Forced Aligner | Alineación forzada palabra/fonema | Modelo español con licencia CC-BY-4.0 y diccionario latinoamericano | Tiempos exactos de fonemas para la boca |
| Gaussian Splatting / NeRF | Reconstrucción neural desde video | Investigación muy activa; los avatares gaussianos son realistas pero difíciles de editar comparados con una malla con texturas | Solo seguimiento; no para Axira editable |

**Diferencia clave:** un video generado es un resultado fijo; para corregirlo se regenera o se retoca la imagen. Una escena 3D tiene geometría, esqueleto y cámara editables: se corrige el defecto en su origen y se vuelve a renderizar.

## Proyectos prácticos de Axira, en orden

Cada uno se aprueba solo con evidencia: video, tabla de fallos con tiempos y comparación contra la versión anterior.

| P | Objetivo | Requiere | Criterio observable de aprobación |
|---|---|---|---|
| 1 | Primer plano hablando con frases difíciles | 1, 2, 3, 4 | Cierra en cada p/b/m (medido); f/v con dientes en el labio; sin dientes que cambian; SyncNet ≥ 5 sin barba; nariz estable cuadro a cuadro |
| 2 | Expresiones y cambio de emoción conservando la identidad | 1, 5 | Misma identidad (verificación facial) en neutral, alegre, seria y sorpresa; cejas antes del acento tonal |
| 3 | Plano medio con manos y gestos | 1, 6 | El ápice del gesto cae en la sílaba acentuada; manos con 5 dedos en todos los cuadros |
| 4 | Cuerpo completo caminando y hablando, pies visibles | 8, 11 | Pie fijo mientras apoya (deslizamiento < 1 % de la altura); cadera sube y baja; pasos en el sonido |
| 5 | Giros, pausas, sentarse, tomar un objeto | 8, 10, 11 | Manos sin atravesar el objeto; peso visible al sentarse |
| 6 | Pelo y ropa con viento suave, moderado e intenso | 12 | Mechones independientes; raíces fijas; más viento = más separación y postura que compensa |
| 7 | Oficina y exterior con luz coherente | 13 | Sombra de contacto; dirección y color de luz iguales entre Axira y el fondo |
| 8 | Conversación en vivo | 7 | Primera palabra en menos de 1.5 s; se calla al ser interrumpida; estado de escucha visible |
| 9 | Video comercial completo de AxiomAI | todo el núcleo | Guion aprobado, tabla de QA sin fallos graves, "Áxiom ei ái" bien pronunciado, sello "Powered by AxiomAI" |

## REGISTRO (estudiado, probado, pendiente, descartado)

### Probado y funciona
- Bocas reales recuperadas de la biblioteca del propio personaje (Rolando: compuerta 9/9).
- Composición para barbas: solo labios del modelo, barba del cuerpo, color de labios ajustado (Reyes v2: nitidez de boca 0.71–0.86 → 1.00–1.40).
- Cierres p/b/m con la foto de boca cerrada en el silencio previo a la explosión (Gaspar 4/6 → 6/6).
- LatentSync a 512 px en GPU para nitidez; voz clonada de Axira en Telnyx (aprobada por Rolando).
- Quitar parpadeos sobrantes de un video generado (`tools/avatar-behavior/blink_edit.py`): Axira v7 saludo 7 parpadeos en 6.9 s (≈ 61/min, varios a mitad de palabra) → v8 con 3 (26/min) en cortes de frase. Cierres p/b/m 4/4 sin cambio. Referencia única, la de ojos más abiertos a ±8 cuadros, y máscara sólida con la forma del ojo abierto (12-dic-2026).

### Descartado, con motivo
- Bocas sueltas pegadas sobre una foto en la web (v3): la quijada y la piel brincan entre bocas.
- Voz Kokoro ef_dora para Axira: a Rolando le pareció fea y con acento de España.
- Certificar la sincronía solo con SyncNet o con correlación boca–audio: no es confiable con barbas.
- Arrastre de barba que empieza sobre el labio: estira el bigote.
- Conservar los parpadeos que trae el generador sin revisarlos uno por uno: en v7 el 1º y el 3º eran asimétricos (parecían guiñada) y el 3º dejaba los ojos entrecerrados ~0.5 s. Lo detectó Rolando.
- Copiar un parpadeo entero o tomar los ojos del cuadro vecino cuando la cabeza gira: la alineación plana no corrige un giro, y salen manchas y ojos fuera de lugar. Ahora los ojos se buscan en todo el video por pose parecida (como las bocas reales).
- Máscara ceñida al ojo (deja el pliegue del ojo abierto: doble borde) o ancha (toca sien y pelo): se usa una elipse por ojo, de esquina a esquina y de bajo la ceja a bajo el párpado.
- Para tapar un parpadeo: mezclar dos referencias de ojos (dobles párpados), máscara con la forma del ojo cerrado (fantasma del párpado) y mezcla a medias en los cuadros de transición (medio parpadeo).

### Pendiente (siguiente estudio)
- Medir el presupuesto de tiempo de P8 (fin de turno, cerebro, voz, cara) y el ejercicio de percepción de Rolando.
- Terminar la prueba de SoulX-FlashHead (Colab T4, v3) y compararla con la v7.
- Probar 18–22 parpadeos/min mientras habla, en vez de 14 (ver `HUMAN_BEHAVIOR.md`), y comparar con Rolando real.
- Axira v8 corregida: 3 parpadeos sintetizados ojo por ojo, simétricos (diferencia ≤ 0.04), cierres p/b/m 4/4. Rolando (2:18 am): la mejor, pero "pestañea un poquito rápido" con 7 cuadros (0.28 s, 1 cuadro cerrado). Ahora 10 cuadros (0.4 s): cierra en 3, 2 cerrado, abre en 5 (`--profile 0.7,0.35,0.1,0.03,0.03,0.12,0.3,0.52,0.72,0.9`). Regla: en conversación relajada, el parpadeo ~0.4 s se ve más natural que uno de 0.28 s. **Aprobada por Rolando (12-dic, 2:26 am): "ahora quedó bien".** No está publicada en la web. Quedan 3 cambios de mirada de 1 cuadro al final de los parpadeos quitados (cuadros 10, 76 y 153).
- Cabeceo de v7: 21° de rango vertical y 14 cambios de dirección en 6.9 s. Hipótesis de exceso; comparar con grabaciones reales antes de corregir.
- Alinear con MFA en español para tener tiempos por fonema, no solo por palabra.
- Prueba de Audio2Face-3D con la voz de Axira (necesita GPU NVIDIA; costo por confirmar con Rolando).
- Áreas 8–12 cuando se decida el camino 3D.
