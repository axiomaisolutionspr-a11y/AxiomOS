# Lección 3: conversar en vivo (área 7, proyecto P8)

12-dic-2026. Nivel: **Estudiado** (fuentes leídas, presupuesto de tiempo sin medir todavía).

## Qué hay que comprender
- En conversación, el **momento** de contestar importa tanto como el contenido.
- Stivers et al. (2009, PNAS 106(26):10587–92, 10 idiomas): en todos se evita hablar encima y se minimiza el silencio entre turnos; los promedios por idioma caen dentro de ~250 ms del promedio general.
- Levinson y Torreira (2015, Frontiers in Psychology, PMC4464110): la pausa entre turnos ronda 200 ms, aunque producir una palabra nueva toma 600 ms o más. Se logra **anticipando** el fin del turno con gramática, entonación y sentido.

## Por qué afecta a Axira
Una máquina no contesta en 200 ms. Si la cadena (oír → entender → pensar → hablar → cara) tarda segundos con la cara congelada, se siente una llamada caída. Dos remedios:
1. **Acortar:** voz y cara empiezan con la primera oración (streaming), sin esperar la respuesta completa.
2. **Llenar con conducta:** al terminar el cliente, Axira muestra que escuchó (asiente, respira, "mm"); el video de escucha r0 ya está en la página de QA (`qa/axira-videollamada-20261210`).

## Presupuesto de tiempo (metas de diseño, NO medidas)
| Paso | Meta |
|---|---|
| Detectar fin del turno del cliente | 0.3–0.7 s |
| Primera oración del cerebro (Brain/OpenAI) | 0.3–0.8 s |
| Primera sílaba de voz | 0.2–0.4 s |
| Primer cuadro de la cara (FlashHead) | pendiente de medir (prueba Colab en curso) |
| **Total hasta que empieza a hablar** | **< 1.5 s** |

## Ejercicio
Rolando hace 5 preguntas por micrófono en la página de QA (precio grabada + 4 libres), cuenta desde que termina de hablar hasta que Axira empieza y anota: natural / un poco lenta / se cayó. Es la medida de percepción ("reportado por el usuario").

## Preguntas de comprensión
1. ¿Por qué la gente contesta en ~0.2 s si preparar una palabra toma ~0.6 s? (Anticipa el fin del turno.)
2. ¿Qué es peor: 1.5 s con Axira asintiendo o 1 s con la cara congelada? (Hipótesis: la cara congelada; comprobar con el ejercicio.)
3. ¿Qué parte de la cadena falta para respuestas libres? (Cara en tiempo real.)

## Criterios de aprobación de P8
Primera palabra < 1.5 s; se calla al ser interrumpida; estado de escucha visible; boca coordinada también en respuestas libres.

## Estado (12-dic-2026)
- Respuestas grabadas (LongCat v7): cumplen todo; 48/48 cierres p/b/m medidos.
- Respuestas libres: voz del navegador + bucle v7 → la boca NO coordina (reportado por el usuario).
- FlashHead (código abierto, Apache-2.0) en Colab T4: v1 falló al montar Drive; v2 faltó `mediapipe`; v3 en curso.

## Fuentes
- Stivers T. et al. (2009). Universals and cultural variation in turn-taking in conversation. PNAS. https://pubmed.ncbi.nlm.nih.gov/19553212/
- Levinson S. C., Torreira F. (2015). Timing in turn-taking and its implications for processing models of language. https://pmc.ncbi.nlm.nih.gov/articles/PMC4464110
