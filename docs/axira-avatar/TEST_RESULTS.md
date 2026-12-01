# Resultados de pruebas (medidos, 1 dic 2026)

Entorno: Chrome headless (Linux, 2 núcleos), servidor local `next dev`. Scripts en `tools/avatar-qa/`. Datos crudos: `evidence/qa-results.json`.

**Voz usada para medir:** espeak-ng genera el audio y el instante real en que empieza cada palabra. El navegador de prueba recibe esos eventos como si fuera la voz del sistema. Así el desfase se mide contra tiempos reales y no contra un estimado propio. Las voces neurales de Chrome, Edge y Safari tienen otro ritmo; por eso hay que calibrarlas en el equipo real (ver CALIBRATION).

**Desfase medido:** distancia entre la boca y la palabra real al empezar cada palabra, justo antes de corregir. Es el peor momento de cada palabra.

## Resumen
| Prueba | Resultado |
|---|---|
| Nariz y ojos intactos (zona sobre la boca, sin movimiento de cabeza) | **0 de 255 de diferencia máxima** en todas las frases, velocidades y modos (antes: el parche de #146 incluía la nariz) |
| FPS escritorio | **60** (frame p95 16.8–17.3 ms) |
| FPS móvil 390×844 @3x, CPU 4× más lenta | **60** (frame p95 18.3–20.3 ms) |
| Boca en reposo al terminar cada frase | peso de reposo **1.0** en las 42 corridas |
| Interrupción (corte a los 0.9 s) | boca en reposo **1.0** a los 300 ms, voz detenida |
| Respuestas seguidas (nueva respuesta mientras habla) | sin errores, boca en reposo 1.0 al final |
| Errores de JavaScript | 0 |

## Desfase boca ↔ voz por palabra
| Escenario | Palabras | Mediana | p90 | % < 80 ms |
|---|---|---|---|---|
| Normal, voz **con** eventos de palabra (Edge, Safari, voces locales) | 91 | **47 ms** | 146 ms | 64 % |
| Rápida, con eventos | 83 | 53 ms | 143 ms | 63 % |
| Lenta, con eventos | 83 | 43 ms | 167 ms | 70 % |
| Normal, voz **sin** eventos de palabra (Chrome con voces de Google, Chrome Android) | 91 | 93 ms | 422 ms | 48 % |
| Rápida, sin eventos | 83 | 115 ms | 279 ms | 40 % |
| Lenta, sin eventos | 83 | 109 ms | 405 ms | 45 % |

No hay acumulación: con eventos, el reloj salta a cada palabra; sin eventos, se re-sincroniza al inicio de cada frase. Las desviaciones grandes salen de frases con pausas largas o listas (“Uno, dos, tres…”, “Déjame ver… Un momento…”), donde la duración real de la pausa no se conoce.

**Meta de < 80 ms:** se cumple en la mediana con voces que envían eventos de palabra. **No se cumple** en todas las palabras ni con voces sin eventos. Para lograrla siempre hace falta una voz que entregue el audio con tiempos (Azure visemas o Kokoro en servidor). Ver RESEARCH §4.

## Por frase (velocidad normal; desfase promedio / máximo en ms)
| Frase | Palabras | Con eventos | Sin eventos | Nariz | FPS | Reposo al final |
|---|---|---|---|---|---|---|
| Buenos días, mi nombre es Axira. | 6 | 47 / 90 | 65 / 132 | 0 | 60 | 1.0 |
| Bienvenido a AxiomAI Solutions. | 5 | 52 / 127 | 83 / 127 | 0 | 60 | 1.0 |
| ¿En qué puedo ayudarte hoy? | 5 | 95 / 203 | 212 / 432 | 0 | 60 | 1.0 |
| Podemos automatizar las operaciones de tu negocio. | 7 | 59 / 124 | 109 / 205 | 0 | 60 | 1.0 |
| Muchísimas gracias por comunicarte con nosotros. | 6 | 33 / 69 | 130 / 269 | 0 | 60 | 1.0 |
| Permíteme verificar esa información. | 4 | 41 / 101 | 28 / 30 | 0 | 60 | 1.0 |
| Mi mamá me preparó una buena comida. | 7 | 59 / 146 | 63 / 173 | 0 | 60 | 1.0 |
| Pepe pidió papas para preparar un plato. | 7 | 72 / 120 | 199 / 327 | 0 | 60 | 1.0 |
| Uno, dos, tres, cuatro, cinco. | 5 | 88 / 185 | 442 / 794 | 0 | 60 | 1.0 |
| Déjame ver... Un momento. Listo, ya lo tengo. (pausas) | 8 | 137 / 549 | 585 / 852 | 0 | 60 | 1.0 |
| Hello, my name is Axira. | 5 | 38 / 73 | 39 / 65 | 0 | 60 | 1.0 |
| Welcome to AxiomAI Solutions. | 5 | 75 / 187 | 64 / 168 | 0 | 60 | 1.0 |
| How may I help you today? | 6 | 87 / 150 | 63 / 169 | 0 | 60 | 1.0 |
| Thank you for contacting our company. | 6 | 84 / 183 | 55 / 185 | 0 | 60 | 1.0 |
| Please give me a moment to verify your information. | 9 | 60 / 245 | 227 / 375 | 0 | 60 | 1.0 |

## Modelo fonético contra voz real (sin navegador, `cmp.mjs`)
Si se conoce la velocidad de la voz, el error por palabra del modelo es: mediana **27 ms** y p90 132 ms (normal), 16/102 ms (rápida), 38/188 ms (lenta).

## Evidencia
- `evidence/antes_despues.mp4`: antes (#146) y después (v2) lado a lado, con el audio real y la palabra que se dice.
- `evidence/antes_despues_camara_lenta.mp4`: lo mismo a 0.25×.
- `evidence/mouth_after.jpg` / `mouth_before.jpg`: zona de la boca cada 100 ms en “Pepe pidió papas…”.
- `evidence/nose_check.png`: reposo / hablando / diferencia. Solo cambia el parche de labios y mandíbula.

## Voz Azure (v2.1)
- Pruebas unitarias de la tabla de visemas y keyframes: 3/3 OK (`tests/avatar-azure-visemes.test.mjs`).
- Sin llave configurada: `/api/avatar/speech-token` responde `enabled:false` y el avatar sigue con la voz del navegador (desfase por palabra en la prueba rápida: 2–140 ms, sin errores).
- **No medido todavía con Azure real:** hace falta la llave del plan F0. Al activarla se mide en el panel.

## Lo que no se pudo probar aquí
- Voces reales de Chrome, Edge, Safari y Android: el entorno de prueba no tiene voces del sistema. Hay que probarlo en Preview desde los equipos reales.
- iPhone físico.
- Parpadeo: no existe en el video fuente (limitación conocida).
