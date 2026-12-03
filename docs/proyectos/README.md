# Dos proyectos, un solo motor (decisión del 3-dic-2026)

Rolando Oquendo (CEO) aprobó separar el trabajo en dos proyectos y avanzar **uno a la vez**. El código del motor
(voz, boca neuronal, cuerpo con LivePortrait, conducta, control de calidad) es **uno solo** y lo usan los dos:
no se duplica.

| | Proyecto 1 — AxiomAI Video Studio (plataforma) | Proyecto 2 — Axira (personaje) |
|---|---|---|
| Meta | Que cualquier negocio haga videos buenos con IA: idea → escenas → voz → presentador → video para cada red | Que Axira se vea y hable natural en videos y, después, en tiempo real dentro del CRM |
| Personaje de prueba | Rolando (tiene buen material grabado) | Axira |
| Documentos | `docs/video-engine/` | `docs/avatar-engine/` (parte de Axira), `docs/axira-avatar/` |
| Estado | **En foco ahora** | En pausa hasta tener material nuevo |
| Lo que lo destraba | Nada: se puede avanzar sin gasto | 1–2 min de Axira hablando de frente, con pausas (o GPU autorizada) |

## Orden del Proyecto 1 (plataforma) — sin gasto
1. Reglas del currículo que faltan en el motor: nivel de música medido contra la voz (≥ 20 dB por debajo) y
   validador de zonas seguras con el texto real renderizado, por destino (TikTok, Reels, Shorts…).
2. Modo destino completo (márgenes, duración y densidad de texto por red).
3. Editor del Studio: más control por escena (reordenar, duplicar, cambiar plano, quitar texto).
4. Plantillas por industria (autopartes, robótica, servicios) que pasen el validador.
5. Con autorización de gasto: escritor con IA (clave del modelo de lenguaje en el servidor), fondos/clips con
   GPU, servidor propio para publicar el Studio.

## Orden del Proyecto 2 (Axira) — cuando se retome
1. Grabación nueva de Axira (1–2 min de frente) → bocas reales propias y nitidez (única falla de la compuerta).
2. Sonrisa planificada en frases alegres; mirada (sacadas).
3. Axira en tiempo real para el CRM (`docs/avatar-engine/MODEL_COMPARISON.md`, opción D).

Regla: un ciclo de trabajo toca un solo proyecto. Si un cambio del motor afecta al otro, se anota en el
`CHANGELOG` de ambos, pero no se trabaja en los dos a la vez.
