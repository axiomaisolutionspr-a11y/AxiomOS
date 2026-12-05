# De una idea a un video completo — flujo de producción

Rolando da una idea breve; Claude (el director) la convierte en un plan de producción y el motor hace el resto.
Nada se da por hecho: cada recurso queda marcado como **usuario**, **generado** o **provisional**, y la revisión se mide sobre el archivo.

## Los 6 pasos

| Paso | Quién | Qué sale |
|---|---|---|
| 1. Interpretar la idea | Claude | `brief`: propósito, audiencia, tono, mensaje, llamada a la acción, **supuestos** (y preguntas solo si falta algo esencial) |
| 2. Concepto y guion | Claude | escenas con rol (gancho → problema → solución → beneficio → prueba → CTA), diálogos naturales; Axira en español de Puerto Rico |
| 3. Diseño de escenas | Claude | por escena: segundos, ambiente, personajes, acción, encuadre, cámara, luz, gráficos, música/efectos, transición. **Biblia** de continuidad: rasgos, vestuario y voz de cada personaje; ambientes con su luz; paleta; objetos; marca |
| 4. Recursos | motor | ambientes (foto del cliente → plano generado en GPU → tarjeta provisional), referencia aprobada del personaje, música propia hecha por código, efectos propios, prompts por plano **construidos solo desde la biblia** |
| 5. Producción | motor + GPU | planos de avatar con sincronía labial (LongCat-Video-Avatar 1.6), planos de ambiente (LongCat-Video, el 2.º y siguientes parten del 1.º para que la persona y el lugar no cambien), gráficos y montaje en CPU, sello Powered by AxiomAI |
| 6. Revisión | motor | formato, duración, volumen (−14 LUFS), tramos negros, imagen congelada, silencios, **dicción** (se transcribe el audio y se compara con el guion) y, en planos de avatar, **SyncNet por ventanas** |

## Cómo se corre

```bash
# 1–3: Claude escribe el plan (ejemplo completo: docs/video-engine/ejemplos/axira-llamadas-reels.plan.json)
# 4–6, borrador sin GPU (gratis): documentos + recursos + video BORRADOR + revisión
node tools/video-engine/produce.mjs plan.json --out ~/axiomai-studio/producciones/<id> --gpu-package
# GPU (con autorización de gasto): subir <id>/gpu_job/ a Drive → axiomai-render/jobs/<id>-gpu/, alquilar la máquina,
# Restore → /workspace/job/ (render/README.md). Al volver los resultados:
node tools/video-engine/produce.mjs plan.json --out ~/axiomai-studio/producciones/<id> --shots <carpeta de resultados>
```

Salida: `01_brief.md`, `02_guion.md`, `03_escenas.md` (encuadre, cámara, luz, audio y el prompt de cada plano),
`04_continuidad.md` (biblia + errores y avisos del plan), `assets.json` (procedencia de cada recurso), `spec.json`,
el video (`_BORRADOR` mientras haya algo provisional; en modo comercial el motor renombra `_NO_APROBADO` lo que su
compuerta no aprueba), `05_revision.md` y `RESUMEN.md` (lo creado, supuestos, avisos, pendientes del usuario).

## Reglas que el validador hace cumplir (`app/lib/video-engine/production.mjs`)
- Todo personaje y ambiente usado en una escena existe en la biblia; un cambio de vestuario necesita motivo.
- Plano de avatar = diálogo de una sola persona; en plano general la boca no se puede juzgar (aviso).
- Palabras por escena a ritmo natural (≈ 2.6 palabras/s en español); planos de más de ~10 s derivan (aviso).
- Voz `provisional` sirve para ritmo y guion, no para publicar; voz `clonada` exige consentimiento registrado.
- El logo oficial no se altera.

## Lo que se aprendió en la prueba pr-004 (5-dic-2026, A100 Ontario, $2.74 en total)
- LongCat 1.6 adelanta la imagen 2 cuadros (80 ms) en todas las ventanas: el worker ahora la retrasa 80 ms (`offset -0.08`); con eso SyncNet da 0 en cada ventana de 2 s (confianza 8.2–8.8).
- 720p: ≈ 48 s por paso × 8 pasos por segmento de 3.2 s → **≈ 2.3 min de GPU por segundo de video** (A100 PCIe). 480p: ≈ 56 s de GPU por segundo.
- Al final de un render de 720p el script de LongCat dio `BrokenPipe` después de escribir el video completo; el worker ahora acepta el video si cubre la voz.
- Una foto de medio cuerpo no camina: con el pedido de caminar el modelo mantuvo el plano medio. Para caminar hace falta una referencia de cuerpo entero.
- La foto de referencia actual de Axira tiene la marca ✦ de Gemini abajo a la derecha y el modelo la copia a la manga. Hace falta una versión limpia de la referencia (no se borra la marca por nuestra cuenta).

## Pendiente
- Voz final de los personajes para guiones nuevos (grabación o voz aprobada). Sin ella los planos de avatar quedan bloqueados en el paquete GPU.
- Colocar a un personaje en un ambiente distinto al de su foto: necesita un modelo de edición de imagen en GPU (p. ej. Qwen-Image-Edit, Apache 2.0) — no integrado aún.
- Música: la cama hecha por código es funcional; para música destacada, archivo del cliente o modelo de música en GPU (revisar licencia comercial antes).
