# Banco de pruebas de sincronía (QA interno)

Mide el desfase entre la boca y el audio contra tiempos reales. espeak-ng (GPL) se usa **solo aquí**, no se distribuye.

| Archivo | Qué hace |
|---|---|
| `make_corpus.mjs` / `corpus.json` | Corpus: 13 frases de negocio ES/EN × 5 condiciones + 60 s + 142 s |
| `make_holdout.mjs` / `holdout.json` | Validación con frases nuevas (no se usan para ajustar) |
| `gen_truth.py` | Genera audio + instante real de cada palabra y fonema; inserta pausas y ruido |
| `evaluate.mjs` | Compara reloj del audio vs reloj estimado por prueba |
| `summary.mjs` | Estadística por palabra (mediana, p90, % < 50 ms) |
| `tune.mjs` | Búsqueda en cuadrícula de los umbrales del alineador |

Pasos completos en `docs/axira-avatar/EXPERIMENTS.md`.
