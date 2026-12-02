# Calibración

Panel interno: **`/prospectos/avatar`** (pide el PIN del CRM; los clientes no lo ven y la página no se indexa).

## Qué tiene
- Vista del avatar en vivo con FPS, desfase por palabra, velocidad aprendida y la voz que está usando el navegador.
- Botones: **Probar frase**, **Todas** (frases seguidas), **Interrumpir**, español/inglés, lista de frases de prueba y campo libre.
- **Restaurar valores originales** y **Copiar configuración** (JSON).

## Parámetros
| Parámetro | Defecto | Rango | Efecto |
|---|---|---|---|
| Intensidad de la boca | 0.9 | 0.2–1 | Cuánto se notan las formas |
| Apertura máxima | 0.85 | 0.3–1 | Tope de la “A” (menos = menos exagerado) |
| Suavidad al abrir (ms) | 38 | 5–200 | Constante de tiempo al abrir |
| Suavidad al cerrar (ms) | 55 | 5–300 | Constante de tiempo al cerrar |
| Velocidad de la voz | 1 | 0.7–1.4 | `rate` de la voz |
| Retraso boca/voz (ms) | 0 | −300–300 | + = la boca va más tarde |
| Movimiento de cabeza | 0.5 | 0–1 | Movimiento natural independiente de la voz |
| Largo de cada frase | 110 | 40–240 | Más corto = re-sincroniza más seguido |
| Calidad | 1 | 0.5–1 | Resolución del render (equipos lentos) |
| Animación activada | sí | — | Apagado = foto fija |
| Diagnóstico | no | — | FPS y formas activas sobre la cara |

## Audio real (AxiomAI Avatar Studio)
Sección inferior del panel: subir un audio + guion, **Alinear**, **Reproducir**, comparar **lado a lado** con el método anterior, revisar a **0.5× / 0.25×** y **Exportar video**. Usa el reloj del audio (ver AUDIO_CLOCK.md). El mismo *Retraso boca/voz* aplica como ajuste fino. Detalles en VIDEO_GENERATOR.md.

Parámetros del alineador (no se tocan desde el panel; están en `TUNE` de `audio-align.mjs`, ver AUDIO_CLOCK.md): `vDip 10`, `lDip 10`, `durW 1`, `silCost 0.8`.

## Dónde se guardan
- Los cambios del panel se guardan **en ese navegador** (`localStorage`, clave `avatar-engine:<id>:params`). Sirven para probar.
- Para que apliquen a todos: **Copiar configuración** y pegar el JSON en `params` de `public/avatars/<id>/manifest.json` (vía PR).
- La velocidad aprendida de cada voz se guarda en `avatar-engine:speed:<voz>`.

## Procedimiento recomendado
1. Abrir el panel en el equipo y navegador que usarán los clientes (Chrome en Android, Safari en iPhone, Edge/Chrome en PC).
2. Tocar **Todas** dos veces (la primera aprende la velocidad de la voz).
3. Ver “palabras sincronizadas”: si es 0, la voz no envía eventos de palabra; bajar *Largo de cada frase* a 70–90.
4. Si la boca va adelantada, subir *Retraso*; si va tarde, bajarlo (pasos de 20 ms).
5. Si se ve exagerada, bajar *Apertura máxima* antes que *Intensidad*.
