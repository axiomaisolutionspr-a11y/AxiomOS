# Lección 2: cómo se ve el habla (español de Puerto Rico)

Estudiada el 12-dic-2026. Nivel: estudiado, con parte ya aplicada en `BARBAS_Y_CIERRES.md`.

## Qué hay que comprender

1. **La boca no muestra cada letra.** Varios sonidos comparten la misma forma visible (visema). Los estudios proponen entre 11 y 15 visemas; para el español, un trabajo de lectura de labios encontró 20 como cantidad óptima (Fernández-López y Sukno, 2017). No existe una forma de boca exclusiva por letra.
2. **Lo que sí se ve, y el ojo exige:**
   - p, b, m: labios cerrados del todo.
   - f (y v cuando se pronuncia labiodental): dientes de arriba sobre el labio de abajo.
   - o, u: labios redondeados y adelantados.
   - a: quijada abierta; e, i: labios estirados.
   - l, t, d, n: la punta de la lengua toca detrás de los dientes. Se ve solo con la boca abierta y buena luz.
3. **Lo que casi no se ve:** la erre (vibra la punta de la lengua o la parte de atrás), k, g y j (atrás, en el velo del paladar) y la aspiración. Animar estos sonidos con formas de labio inventadas es un error.
4. **Coarticulación:** la boca se prepara para el sonido siguiente. Por ejemplo, en "su" los labios ya se redondean durante la s. Por eso la boca va ligeramente adelantada al audio y las transiciones se mezclan.

## Rasgos del español de Puerto Rico que importan para la animación

Hay que comprobarlos en la voz real de Axira antes de afirmarlos; no todos los hablantes los usan.

| Rasgo | Qué pasa | Efecto visible |
|---|---|---|
| Aspiración de la s final ("loh amigoh") | La s al final de sílaba sale como una h suave; un estudio la midió en cerca de la mitad de los casos | No hay sonrisa sibilante: la boca queda relajada o pasa directo a la vocal siguiente |
| Lateralización de la r final ("Puelto Rico") | La r al final de sílaba se acerca a una l; es más frecuente antes de pausa y de consonante oclusiva | La lengua toca arriba; los labios casi no cambian |
| Erre velar o "arrastrada" ("Rico", "carro") | La rr se hace atrás, no con la punta | Sin vibración visible de la punta; boca más neutra |
| n final velar ("pan" con la lengua atrás) | La n final se hace atrás | La punta de la lengua no sube |
| **Seseo** (sin la "z" de España) | z y c suenan como s | **Nunca** la lengua entre los dientes. Una voz con acento de España sí la muestra: otra razón para la voz de Axira con acento de PR |

## Por qué afecta el resultado de Axira
- Si la boca de Axira dibuja una erre o una z de España, se ve extranjera aunque la voz sea puertorriqueña.
- Si la boca forma una s marcada donde el audio aspira, la boca "dice" algo que no se oye.

## Ejercicio aplicado (cuando haya audio de Axira con PR marcado)
1. Grabar o generar la frase: "Los muchachos de Puerto Rico compraron pan y mangos para el viernes".
2. Alinearla por palabra (Whisper) y por fonema (Montreal Forced Aligner, modelo en español).
3. Revisar cuadro a cuadro:
   - cierres en m, p y b ("muchachos", "Puerto", "compraron", "mangos", "para");
   - f/v en "viernes";
   - redondeo en "Los", "Rico" y "mangos";
   - que no aparezca la lengua entre los dientes en ninguna s.

## Criterios de aprobación
- Todos los p/b/m cierran (medido: separación interna de labios menor de 0.035 del ancho de la boca).
- Ninguna forma de boca ajena al sonido real (visto a ojo).
- Transiciones sin saltos de más de un visema en un cuadro.

## Fuentes (consultadas el 12-dic-2026)
- Fernández-López y Sukno (2017), *Automatic Viseme Vocabulary Construction to Enhance Continuous Lip-reading*, arXiv:1704.08035.
- Hammond, *The phonology of /s/ in unaffected Puerto Rican jíbaro speech* (aspiración ~47 %).
- Estudios de lateralización de /r/ implosiva en PR (Cleveland State, 2014) y del Corpus de Ohio State (dialectos.osu.edu).
- Montreal Forced Aligner, modelo `spanish_mfa` (CC-BY-4.0), huggingface.co/MontrealCorpusTools/spanish_mfa.

Siguiente paso: instalar MFA y medir los rasgos de PR en las grabaciones reales de la voz de Axira.
