# Registro de experimentos

Cada fila se puede repetir. Métrica principal: error entre el inicio real de cada palabra en el audio y el inicio que usa la boca (ms). "Promedio" = promedio de las medianas/p90 por prueba (67 pruebas del corpus).

## Cómo repetir
```bash
apt-get install -y espeak-ng                               # solo QA (GPL, no se distribuye)
node tools/avatar-align/make_corpus.mjs  > /tmp/corpus.json    # o usar tools/avatar-align/corpus.json
node tools/avatar-align/make_holdout.mjs > /tmp/holdout.json
python3 tools/avatar-align/gen_truth.py /tmp/corpus.json  /tmp/axq   # audio + tiempos reales de palabras y fonemas
python3 tools/avatar-align/gen_truth.py /tmp/holdout.json /tmp/axh
node tools/avatar-align/evaluate.mjs /tmp/axq /tmp/corpus-results.json   # tabla por prueba
node tools/avatar-align/summary.mjs  /tmp/corpus-results.json            # estadística por palabra
node tools/avatar-align/tune.mjs /tmp/axq                                # búsqueda de umbrales (~15 min)
```
El corpus (13 frases de negocio ES/EN × normal, rápida, lenta, con pausas no escritas, con ruido + 60 s + 142 s) y la validación (10 frases nuevas × 3 condiciones) están en `tools/avatar-align/corpus.json` y `holdout.json`.

## Historial (1 dic 2026)
| # | Cambio | Promedio mediana / p90 (ms) | Silencio con boca abierta | Nota |
|---|---|---|---|---|
| E0 | Reloj estimado (v2 sin eventos de palabra), con inicio y velocidad perfectos | 251 / 384 | 20.2 % | Referencia |
| E1 | Alineador en 2 etapas (palabras→tramos, luego fonemas) | 33 / 141 | 0 % | Español bien; fallaba con pausas junto a comas |
| E2 | Una sola pasada con ventana en tiempo de habla | 38 / 146 | 0 % | Robusto a pausas no escritas |
| E3 | Separar contraste de voz (`en`) y actividad (`act`) | 67 / 154 | 1.5 % | El silencio digital (−100 dB) aplastaba la escala; ES con pausas: 16–26 ms. Inglés empeoró |
| E4 | Costos de salto de fonema; “e” muda en inglés corregida | 58 / 137 | 0.2 % | |
| E5 | Rasgo `dip` (caída local) + verdad = primer fonema de cada palabra | 38 / 131 | 0 % | Los eventos de palabra de espeak se adelantan 100–150 ms |
| E6 | Léxico de pronunciación inglés (~250 palabras) | 56 / 144 | 0.1 % | Inglés mejoró salvo “part number” |
| E7 | Costo de saltar vocal en inglés 5 | 35 / 120 | 0.1 % | |
| E8 | Búsqueda en cuadrícula: `vDip 10, lDip 10, durW 1` | ES 22 / 61 · EN 36 / 177 | 0 % | 54 combinaciones |
| E9 | Validación en frases no vistas | 29 / 118 | 0.6 % | Sin sobreajuste salvo ruido fuerte |
| E10 | Restar ruido de fondo a `hf` | 25 / 95 | 0 % | |
| E11 | Siglas deletreadas (“ATH” → “a te hache”), excepciones habladas (IVU…) | 25 / 95 (validación 22 / 96) | 0–0.1 % | **Versión publicada (v2.3)** |

## Resultado final por palabra (todas las palabras juntas)
| Conjunto | Palabras | Mediana | p90 | p95 | < 50 ms | < 80 ms | Reloj estimado: mediana / p90 / < 50 ms |
|---|---|---|---|---|---|---|---|
| Corpus, todo | ver `evidence/v2.3/resumen-corpus.json` | **21** | 110 | 198 | **77.8 %** | 86.1 % | 281 / 883 / 12.5 % |
| Corpus, español | | **21** | **64** | 130 | **83.3 %** | 90.9 % | 290 / 921 / 11.2 % |
| Corpus, inglés | | 23 | 225 | 299 | 61.8 % | 72.0 % | 248 / 626 / 16.1 % |
| Corpus, 60 s y 142 s | | **21** | **61** | 94 | 82.6 % | 92.4 % | 690 / 1115 / 4.6 % |
| Validación, todo | | **21** | 111 | 215 | **78.5 %** | 86.8 % | 176 / 535 / 19.8 % |
| Validación, español | | 23 | 102 | 200 | 79.8 % | 87.6 % | 198 / 563 / 18.8 % |
| Validación, inglés | | 18 | 127 | 219 | 75.2 % | 84.8 % | 134 / 446 / 22.4 % |

## Pendientes medidos (lo que aún falla)
- Inglés con palabras fuera del léxico y siglas: p90 de 225 ms. Siguiente paso: ampliar el léxico con las palabras que use cada cliente, o usar los visemas del proveedor de voz cuando existan.
- Ruido fuerte (−18 dB): p90 de 182 ms. En grabaciones de llamadas conviene limpiar el audio antes.
- La voz de prueba (espeak) es sintética. Falta medir con la voz real de Axira (Katie) y con voces neurales: requiere un audio de ejemplo y su guion.
