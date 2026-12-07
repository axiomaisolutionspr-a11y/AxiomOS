# Costos

Precios de proveedores externos: **verificar antes de contratar** (cambian). Aquí solo se calculan costos con datos medidos o conocidos. No se contrató ni activó ningún servicio.

## Lo que cuesta hoy el motor
| Componente | Dónde corre | Costo |
|---|---|---|
| Avatar en vivo (canvas, 60 FPS medido) | Navegador del usuario | $0 |
| Alineación con el audio (~16 ms por segundo de audio) | Navegador del usuario o la PC que genera el video | $0 |
| Voz del navegador (respaldo) | Equipo del usuario | $0 |
| Generador de video | PC de la oficina o servidor propio (CPU, sin GPU) | $0 en equipo propio |

**Costo por minuto de conversación:** $0 de motor de avatar. El único costo variable posible es la **voz con audio** (necesaria para usar el reloj del audio en vivo), ver abajo.

**Costo por minuto de video generado:** $0 en equipo propio. Medido: 1 minuto de audio ≈ 1.6 minutos de procesamiento en 2 núcleos (ambos formatos). Una PC normal de oficina produce ~37 minutos de video por hora de trabajo.

**GPU:** no hace falta. Solo haría falta para modelos generativos (LatentSync, MuseTalk) si en el futuro se quiere animar la cara completa a partir de una foto.

## Opciones de voz con audio (para Axira en vivo con reloj del audio)
| Opción | Costo | Notas |
|---|---|---|
| Azure Speech plan F0 (ya integrado, AZURE_SETUP.md) | Gratis hasta 0.5 M caracteres/mes | Español hablado ≈ 800–1 000 caracteres por minuto → **≈ 500–600 minutos de voz al mes gratis**. Requiere cuenta Azure del dueño. |
| Kokoro TTS en servidor propio (Apache 2.0) | Costo del servidor | Tiene voces en español; sin costo por minuto. Hay que evaluar calidad del acento puertorriqueño. |
| Telnyx TTS (voz de Katie, la de las llamadas) | Según tarifa de Telnyx | Daría la misma voz que el teléfono. Requiere confirmar API y precio. |

## Escala por clientes (motor de avatar)
| Clientes | Avatar en vivo | Videos | Infraestructura adicional |
|---|---|---|---|
| 10 | $0 | $0 (PC de la oficina) | Ninguna |
| 100 | $0 (cada navegador hace el trabajo) | Una PC dedicada o VPS de CPU si se generan muchos videos | Opcional |
| 1 000 | $0 | Cola de render en 1–2 servidores de CPU | A decidir con volumen real |

El costo que sí escala es la **voz con audio** si se elige un proveedor de pago. Con el plan gratis de Azure por cliente o una voz propia (Kokoro) se mantiene en $0 por minuto. Antes de contratar, presentar a Rolando costo y beneficio de cada opción.
