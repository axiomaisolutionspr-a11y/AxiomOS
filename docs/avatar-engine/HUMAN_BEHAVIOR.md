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
