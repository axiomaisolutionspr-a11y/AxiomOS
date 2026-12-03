# Estado del proyecto y próximos pasos (3-dic-2026)

> Proyecto 2 (Axira). 3-dic-2026: el CEO autorizó la prueba de GPU (≈ $5–7, tope 4 h); paquete listo en `lab/gpu/`,
> pendiente de que se cree el pod (runpod.io no es alcanzable desde esta sesión). Banco de conocimiento: `research/`.

Rama: `feat/axira-avatar-engine` (QA). Producción, CRM, telefonía y redes: sin tocar. Gasto: $0.

| Área | Estado | Evidencia |
|---|---|---|
| Sincronía labial Rolando | **Validado** (compuerta 9/9) | `TEST_RESULTS.md` |
| Silencios sin articulación | **Validado** (Rolando y Axira) | pausas 0.057 / 0.049–0.10 |
| Mancha borrosa de la boca | **Validado** en Rolando; Axira limitada por su fuente (grabación de pantalla) | nitidez 2.22 |
| Parpadeo real | **Validado** Rolando; Axira **probado** (vía LivePortrait) | `TEST_RESULTS.md` |
| Axira de frente | **Probado** — v5: cuerpo tan largo como la voz, parpadeo y cejas planificados, compuerta 8/9 | `axira_v5_cuerpo_largo.mp4` |
| Cabeza con intención | **Implementado y probado** (2-D + LivePortrait en Axira) | `plan_conducta_rolando.json` |
| Expresiones (cejas, sonrisa) | Parcial: cejas con intención en preguntas (v5); sonrisa aún no planificada | `FACIAL_ANIMATION.md` |
| Manos, cuerpo, caminar | **Bloqueado**: GPU sin autorizar o grabación nueva | `BODY_ANIMATION.md` |
| Motor de imágenes tipo Nano Banana | Investigado / pendiente (Fase 3) | — |
| Texto/imagen a video tipo Veo | Investigado / pendiente (Fase 4, GPU) | — |
| Director + editor tipo Steve AI | **Implementado** base (Studio local) | `docs/video-engine/STUDIO.md` |
| Avatar en tiempo real para el CRM | Investigado / pendiente (Fase 6) | `MODEL_COMPARISON.md` opción D |
| Comercialización | Pendiente (Fase 7) | — |

## Próximos pasos técnicos (en orden)
1. **Axira, más material**: 1–2 min de Axira hablando de frente (como el clip nuevo) activarían la búsqueda de
   bocas reales (con 5 s se descarta sola) y darían parpadeos propios. Subir `source_max_dim` de LivePortrait.
   Parpadeo de v4 más marcado (ojos ×2.5).
2. ~~Cuerpo tan largo como el audio~~ y ~~cejas en preguntas~~: hechos en v5 (4.º ciclo).
3. **Nitidez de la boca de Axira** (falla única de la compuerta): material propio o GPU; sonrisa planificada
   (puntos 3/7/13/14/16/17/20 de LivePortrait) en frases alegres.
4. Pruebas pendientes: inglés, preguntas, alegría, videos largos.
5. Con autorización: prueba de GPU (~$3–5) para manos/cuerpo y velocidad (LivePortrait en GPU ≈ 50× más rápido).
