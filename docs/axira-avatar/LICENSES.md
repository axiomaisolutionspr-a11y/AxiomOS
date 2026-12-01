# Licencias y derechos

## Lo que se distribuye con el producto
| Componente | Licencia | Uso comercial |
|---|---|---|
| Código del motor (`app/lib/avatar-engine`, `app/components/avatar`) | Propiedad de AxiomAI Solutions LLC | Sí |
| Imágenes de Axira (`public/avatars/axira`) | Derivadas del video `Axira_y_santa_scene_2.mp4`, uso autorizado por el dueño de AxiomAI | Sí, para productos de AxiomAI |
| Web Speech API (voz del navegador) | Estándar del navegador; las voces pertenecen al sistema/navegador del usuario | Sí (se reproduce en el equipo del usuario) |
| React / Next.js | MIT | Sí |
| Azure Speech SDK (`microsoft-cognitiveservices-speech-sdk`) | MIT | Sí (el servicio se rige por los términos de Azure; plan F0 gratis) |

## Herramientas que NO se distribuyen
| Herramienta | Licencia | Uso |
|---|---|---|
| OpenCV (constructor) | Apache 2.0 | Construir avatares offline |
| ffmpeg | LGPL/GPL según compilación | Extraer cuadros offline |
| espeak-ng | GPL v3 | Solo QA (voz con tiempos reales para medir) |
| Playwright | Apache 2.0 | Solo QA |

## Descartadas por licencia
Wav2Lip (no comercial), modelos de InsightFace usados por LivePortrait (no comerciales), SadTalker (depende de Basel Face Model, no comercial), modelos dlib/LBF de 68 puntos entrenados con iBUG 300-W (no comerciales; se retiraron del flujo y se reemplazaron por ORB).

## Avatares de clientes
Antes de construir un avatar con la cara de una persona se requiere su **autorización escrita** para uso comercial de su imagen y voz. Guardar la autorización con el contrato del cliente (no en este repositorio).
