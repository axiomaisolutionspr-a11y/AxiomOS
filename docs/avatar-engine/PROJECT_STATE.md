# Estado del proyecto y próximos pasos (3-dic-2026)

Rama: `feat/axira-avatar-engine` (QA). Producción, CRM, telefonía y redes: sin tocar. Gasto: $0.

| Área | Estado | Evidencia |
|---|---|---|
| Sincronía labial Rolando | **Validado** (compuerta 9/9) | `TEST_RESULTS.md` |
| Silencios sin articulación | **Validado** (Rolando y Axira) | pausas 0.057 / 0.049–0.10 |
| Mancha borrosa de la boca | **Validado** en Rolando; Axira limitada por su fuente (grabación de pantalla) | nitidez 2.22 |
| Parpadeo real | **Validado** Rolando; Axira **probado** (vía LivePortrait) | `TEST_RESULTS.md` |
| Axira de frente | **Probado** — v4 desde el video nuevo: 0.3°, expresiva, compuerta 7/9 | `comparacion_axira_v4.mp4` |
| Cabeza con intención | **Implementado y probado** (2-D + LivePortrait en Axira) | `plan_conducta_rolando.json` |
| Expresiones (cejas, sonrisa) | Parcial: Axira recibe 45 % de las cejas/mejillas del conductor | — |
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
2. **Cuerpo de Axira tan largo como el audio** (sin ida y vuelta): plantilla de movimiento de 15–20 s con
   parpadeos repartidos por el planificador de `behavior.py`. Costo: ~1 h de CPU por cada 15 s.
3. **Expresión con intención**: subir cejas en preguntas y énfasis vía la plantilla de LivePortrait
   (índices de cejas), en vez de copiar las del conductor.
4. Pruebas pendientes: inglés, preguntas, alegría, videos largos.
5. Con autorización: prueba de GPU (~$3–5) para manos/cuerpo y velocidad (LivePortrait en GPU ≈ 50× más rápido).
