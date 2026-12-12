# Comportamiento humano al hablar y escuchar

Medido en las grabaciones reales de Rolando (`evidence/auditoria_humano_*.json`) y guiado por literatura.
Lo marcado "medido" sale de nuestros datos; lo marcado "literatura" es de las fuentes de `RESEARCH.md`.

| Rasgo | Qué hace una persona | Regla en `behavior.py` |
|---|---|---|
| Parpadeo | 6–14/min medido; 10–20/min literatura; más en pausas y al terminar frase | ~14/min, preferencia al inicio de pausas, ≥ 1.5 s entre parpadeos |
| Cabeza al hablar | se mueve con el ritmo; asiente en palabras importantes (literatura: Hadar et al. 1983; Munhall et al. 2004 — el movimiento de la cabeza ayuda a entender el habla) | asentimiento en inicio de frase y en el golpe de voz más fuerte |
| Cabeza al escuchar | asentimientos lentos y pequeños ("te sigo") | cada ~2.8 s en silencios largos |
| Labios en pausas | casi quietos; a veces entreabiertos (apertura media 0.04, medido) | una sola boca de reposo real, cerrada y relajada |
| Pausas cortas (< 0.7 s) | la boca sigue preparando la palabra siguiente (medido: movimiento 0.09–0.18) | no se fuerza el cierre; solo pausas ≥ 1 s |
| Respiración | inhalación visible antes de frases largas | hombros suben 350 ms antes de cada frase |
| Mirada | contacto con la cámara con desvíos breves al pensar | **pendiente** (falta material de miradas) |
| Manos | gestos "batuta" en el énfasis, ilustrativos al describir (McNeill 1992) | **pendiente** (GPU o grabación) |

Regla general: **ningún movimiento aleatorio sin causa**. Los asentimientos están atados a la voz
(inicio de frase, énfasis); el balanceo es lo único "libre" y es muy pequeño.

## Lección 1 (12-dic-2026): actuar al hablar, con evidencia

Nivel: estudiado. Las reglas marcadas como hipótesis se prueban antes de cambiar el motor.

| Conducta | Qué dice la evidencia | Fuente | Regla para el motor |
|---|---|---|---|
| Parpadeo en conversación | Promedio de 17/min en reposo, 26/min conversando y 4.5/min leyendo (150 personas). No es universal: el 22.7 % parpadeó más en reposo | Bentivoglio et al., *Movement Disorders* 1997 | **Hipótesis:** subir el objetivo al hablar de 14 a 18–22/min, con intervalos irregulares. Medir contra grabaciones reales de Rolando antes de aplicar |
| Por qué sube al hablar | Lo que lo sube es el movimiento complejo de la cara al hablar, no el sonido ni el esfuerzo mental | Brych, Murali y Händel, *PLoS ONE* 2021 | Más parpadeo en tramos de habla que en silencios cortos |
| Cuándo parpadear | Los parpadeos se agrupan cerca del final de las unidades de habla, donde el turno podría terminar | Hömke, Holler y Levinson, *PLoS ONE* 2018 | Preferir el parpadeo al cierre de frase (ya se hace al inicio de pausa) |
| Escuchar con esfuerzo | Cuando cuesta entender, la gente aguanta el parpadeo | Estudio canadiense reportado en Nautilus, dic-2025 | Estado de escucha de Axira: menos parpadeo cuando el cliente habla largo |
| Cejas | Al hablar, las cejas suben alineadas con los acentos tonales y normalmente un poco antes | *Behavioral Sciences* 2023 (entrevistas de programas nocturnos) | Cejas sobre la sílaba con acento tonal, adelantadas unos cuadros (hoy solo se suben en preguntas) |
| Cabeza | El punto máximo del asentimiento coincide con la sílaba acentuada, sobre todo en palabras en foco | Esteve-Gibert et al., *JASA* 2017; Carignan et al. 2020 | Asentimientos en la sílaba acentuada de la palabra importante, no al azar |

**Ejercicio aplicado:** en Axira 2.0 v7 (8.8 s), contar parpadeos, asentimientos y subidas de ceja, y anotar en qué sílaba cae cada uno. Comparar con las reglas.
**Criterio de aprobación:** cada asentimiento y subida de ceja cae a ±2 cuadros de una sílaba acentuada; ningún parpadeo a ritmo fijo.
