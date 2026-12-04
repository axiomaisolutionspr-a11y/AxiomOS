# Comparación de arquitecturas (3-dic-2026)

| | A. Motor actual corregido (CPU) | B. Retrato animado + labios neuronales (GPU) | C. Generación integral cara+cabeza+cuerpo desde audio (GPU) | D. Avatar 3-D / híbrido con blendshapes |
|---|---|---|---|---|
| Ejemplo | MuseTalk + bocas reales + conducta (hoy) | LivePortrait + LatentSync/MuseTalk | EchoMimic V2/V3, OmniAvatar, InfiniteTalk, Wan2.2-S2V | Audio2Face-3D (SDK MIT, modelos NVIDIA Open Model License) + avatar 3-D / Gaussian splatting |
| Realismo de la piel | **Real** (son cuadros reales) | alto | alto, a veces "plástico" | depende del avatar 3-D; hoy menor |
| Identidad | perfecta | muy buena | buena, puede variar | la del modelo 3-D |
| Labios | buenos si la biblioteca es rica | muy buenos | buenos | muy buenos (visemas explícitos) |
| Cabeza/expresión | limitada a lo grabado + 2-D | buena | **la mejor** (gestos, manos) | total control |
| Velocidad | ~10 min por 14 s en 2 núcleos | ~1–3 min por 10 s | 5–20 min por 10 s | tiempo real posible |
| Costo | $0 | GPU ~$0.9/h | GPU $0.9–2.1/h | GPU para crear el avatar; luego barato |
| Licencias | Apache/MIT; **revisar pesos de MuseTalk (HDTF)** | MIT (sin InsightFace) | Apache (verificar cada uno) | SDK MIT; modelos con licencia NVIDIA (uso comercial permitido) |
| Tiempo real | no | casi | no | **sí** |
| Lo que exige | 1–2 min de grabación variada por persona | foto o video | foto o video | escaneo/grabación multi-ángulo |

## Conclusión (mía, basada en las pruebas de hoy)
- **A** ya es la mejor opción gratis para personas con grabación propia (Rolando): la piel y la boca son
  reales y pasa todos los controles. No sirve para quien no tiene buena grabación (Axira hoy).
- **B** es el siguiente paso para Axira y para cejas/cabeza: poca GPU, buena identidad.
- **C** es lo único que da manos y cuerpo creíbles desde audio; es el camino de HeyGen/OmniHuman según
  sus publicaciones.
- **D** es lo que conviene para Axira **en tiempo real dentro del CRM** (videollamada), no para videos
  de marketing.
- No combiné modelos "porque existen": B, C y D no se probaron todavía porque necesitan GPU con cargo,
  que no está autorizada. Esta tabla separa lo medido (A) de lo documentado (B, C, D).
