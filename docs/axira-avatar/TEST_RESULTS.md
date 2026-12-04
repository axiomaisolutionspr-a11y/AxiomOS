# Resultados de pruebas (medidos, 1 dic 2026)

## v2.3 — reloj del audio (nuevo)
Voz de medición: espeak-ng con el instante real de cada fonema (verdad de terreno). 67 pruebas de corpus (13 frases de negocio ES/EN × normal / rápida / lenta / con pausas no escritas / con ruido, más 60 s y 142 s) y **30 pruebas de validación con frases nuevas**. Detalle y cómo repetirlo: EXPERIMENTS.md. Datos: `evidence/v2.3/`.

| Métrica (todas las palabras) | Reloj del audio (v2.3) | Reloj estimado (v2, con inicio y velocidad perfectos) |
|---|---|---|
| Desfase mediano por palabra — corpus / validación | **21 ms / 21 ms** | 281 ms / 176 ms |
| p90 — corpus / validación | 110 ms / 111 ms | 883 ms / 535 ms |
| Palabras con desfase < 50 ms — corpus / validación | **77.8 % / 78.5 %** | 12.5 % / 19.8 % |
| Español (corpus): mediana / p90 / < 50 ms | **21 / 64 ms / 83.3 %** | 290 / 921 ms / 11.2 % |
| Inglés (corpus): mediana / p90 / < 50 ms | 23 / 225 ms / 61.8 % | 248 / 626 ms / 16.1 % |
| Textos largos 60 s y 142 s: mediana / p90 | **21 / 61 ms (sin deriva)** | 690 / 1 115 ms |
| Tiempo de silencio con la boca abierta | **0 % / 0.09 %** | 21.4 % (64 % con pausas no escritas) |
| Desfase audio-video por correlación (tipo SyncNet AV offset) | 0 a 20 ms en todas las pruebas | −300 a +260 ms |
| Tiempo de alineación | ~16 ms por segundo de audio (2 núcleos) | — |
| Demo de 35.6 s (guion comercial) | mediana 18 ms, p90 65 ms, 80 % < 50 ms | — |

**Meta de la misión (< 50 ms en reproducción estable):** se cumple en la mediana en todos los conjuntos y en el 78 % de las palabras (83 % en español). **No se cumple** en todas las palabras: el 10 % peor (inglés con palabras fuera del léxico, ruido fuerte) sigue por encima de 100 ms. Ver “Pendientes medidos” en EXPERIMENTS.md.

**LSE-D / LSE-C (SyncNet):** no se pudieron calcular: los pesos de SyncNet no se pueden descargar desde este entorno. Se usó una medida equivalente y más directa (desfase por palabra contra la verdad de terreno) y la correlación boca-audio. Cuando haya un equipo con acceso, correr SyncNet sobre `evidence/v2.3/*.mp4`.

**Navegador (Chromium, `/prospectos/avatar`, sección Audio real):** alineado en 89–127 ms, 21/21 palabras ubicadas, 0 errores de JavaScript; durante la pausa no escrita la boca nueva vuelve al reposo exacto (diferencia de píxeles 0) mientras la anterior sigue moviéndose; exportación de video con audio verificada (5.7 s).

**Pruebas automáticas:** `node --test tests/avatar-*.test.mjs` → 18/18 (incluye audio sintético: islas de voz, pausas no escritas, boca en reposo, cierre en M, 2 minutos sin deriva, modo sin guion, forma hablada de precios/teléfonos/piezas/siglas). Las 2 fallas de `node --test tests/*.test.mjs` (catálogo comercial) existen igual sin estos cambios.

**Evidencia visual:** `evidence/v2.3/telefono_antes_despues.mp4` (+ cámara lenta), `bilabiales_antes_despues.mp4`, `pausa_boca_3_metodos.jpg`, `axira_demo_horizontal.mp4`, `axira_demo_vertical.mp4`, `studio_audio_real.jpg`.

---

## v2.0 — resultados anteriores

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
