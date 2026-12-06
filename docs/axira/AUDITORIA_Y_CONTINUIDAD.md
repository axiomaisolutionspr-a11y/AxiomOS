# Axira Intelligent Personal Assistant: auditoría, cambios y continuidad

Rama QA: `qa/axira-intelligence-20261205`. Base: `main` @ 1689935 (PR #157).
Producción y bases de datos **sin cambios** en esta fase. Sin claves nuevas y sin gastos nuevos.

## 1. Arquitectura actual (auditada el 5-dic-2026)

| Pieza | Archivo | Qué hace |
|---|---|---|
| Barra y voz «Habla con tu CRM» | `app/prospectos/simple/CrmCommandBar.tsx`, `app/components/AxiraVoice.tsx` | La persona habla o escribe. Axira contesta y propone planes que se aprueban. |
| Reglas fijas | `app/lib/crm-commands.js` | Entienden órdenes exactas sin costo. |
| Motor de IA | `app/lib/axira-command-ai.mjs` (puro) + `app/prospectos/simple/command-ai.ts` (servidor) | OpenAI Responses con salida JSON estricta. Usa el límite mensual de Axira Asiste. |
| Memoria | `axira_asiste.owner_memory` (Neon producción) | Notas, recordatorios con hora, preferencias y correcciones. |
| Avisos | `AxiraAlerts.tsx`, `app/lib/axira-alerts.mjs`, `/api/cron/axira-resumen` | Avisos hablados y resumen diario por correo. |
| Voz | Web Speech API del navegador (dictado + síntesis); Karina es-PR en Edge | Sin costo por uso. |

Modelo: `AXIRA_ASISTE_MODEL` u `OPENAI_MODEL` (Vercel). El esfuerzo de razonamiento ahora se controla con `AXIRA_COMMAND_EFFORT` (por defecto `medium`).

## 2. Causas reales de lo que reportó Alex

| Síntoma | Causa encontrada | Corrección |
|---|---|---|
| «Como quiera sugiere lo mismo» / genérico | Las **reglas fijas contestaban primero**. «¿A quién le doy seguimiento?» caía en la regla de «seguimiento» y devolvía siempre la misma lista. | Solo las órdenes simples y exactas («pasa a Luis a Interesado») van por reglas. Todo lo demás va a la IA (`isSimpleCommand`). |
| No se adapta a correcciones | **Cada pregunta llegaba sola**, sin el historial. La IA nunca veía «no incluyas a los curiosos». | La barra y la voz comparten un historial de 16 turnos que se manda en cada pregunta (`historyInput`). La instrucción le ordena aplicar la corrección y no repetir. |
| Recomienda seguimiento a curiosos y errores | La IA solo veía **el último mensaje recortado a 140 caracteres**, y la instrucción decía «prioriza a todo el que escribió y no se le contestó». | La IA ahora recibe los últimos 6 a 8 mensajes de ambos lados, las notas y lo que pidió el cliente. Hay 11 clasificaciones con evidencia y confianza (`LEAD_CLASSES`). Sin razón comercial no hay seguimiento. |
| Vuelve a sugerir a quien ya se corrigió | No había dónde guardar correcciones. | Las correcciones se guardan en la memoria (`[clasificacion:id] clase`) y **el código** bloquea mensajes y seguimientos a curioso, error, spam o sin interés, aunque la IA se equivoque. Las preferencias permanentes se guardan como «Preferencia: …». |
| «Con la voz da problemas en el teléfono» | (a) El saludo esperaba una llamada al servidor antes de hablar: el teléfono bloquea la voz que no empieza con el toque. (b) iOS a veces no avisa que terminó de hablar y el micrófono nunca abría. (c) Chrome corta las frases largas. (d) Si el teléfono no tenía es-PR, el dictado fallaba sin avisar. (e) Android termina el dictado sin marcar el resultado final y se perdía lo dicho. (f) El micrófono podía captar la voz de Axira. | (a) Habla primero y después hace la llamada al servidor. (b) Un reloj de respaldo da por terminado el turno. (c) Habla oración por oración. (d) Prueba es-PR, es-US, es-ES y es-MX en ese orden. (e) Usa el último texto parcial. (f) Nunca escucha mientras habla, espera 350 ms y descarta lo que oye si coincide con lo que ella dijo. Tocar mientras habla la interrumpe. Errores claros para micrófono ocupado y falta de internet. |
| «No es autónomo» | La IA solo podía proponer 8 tipos de acción. No busca en internet ni lee documentos. | Fase 1: preguntas generales con conocimiento propio (modo automático). Las herramientas nuevas quedan en la fase 2 (abajo). |

## 3. Componentes del catálogo AxiomAI (modulares)

- **Axira Intelligence Engine**: `axira-command-ai.mjs` (instrucciones, esquema, contexto, historial, validación).
- **Axira Lead Intelligence**: `LEAD_CLASSES`, `NO_FOLLOWUP`, clasificaciones con evidencia y bloqueo por correcciones.
- **Axira Memory**: `owner_memory` + `splitMemory` (notas, recordatorios, preferencias, correcciones).
- **Axira Action Engine**: planes validados (`toCommandResults`) que se ejecutan con `runCommandSteps` después de aprobarlos.
- **Axira Voice Live**: `AxiraVoice.tsx` (Web Speech con las correcciones de móvil).
- **Axira Companion**: hoy hay mini ventana dentro del CRM y ventana aparte (Document Picture-in-Picture en Chrome/Edge de computadora). La aplicación independiente queda en la fase 2.

## 4. Investigación aplicada

- **ReAct** (Yao et al., Princeton/Google, 2022): razonar y actuar intercalados. Se aplicó con una salida estructurada que separa respuesta, clasificaciones y acciones, y con el sistema (no el modelo) ejecutando y verificando.
- **Generative Agents** (Park et al., Stanford, 2023) y **MemGPT** (Packer et al., UC Berkeley, 2023): memoria por capas. Se aplicó separando conversación actual (historial), memoria persistente (preferencias y correcciones) y datos del CRM.
- **Reflexion** (Shinn et al., 2023): aprender de la retroalimentación verbal sin reentrenar. Las correcciones del dueño se guardan como texto y se reinyectan. No se reentrena el modelo.
- **HCI de voz**: turnos explícitos, sin escuchar mientras habla (evita el ciclo de eco), interrupción con un toque, y transcripción visible mientras se dicta.

## 5. Pruebas (resumen; detalle en `tests/axira-intelligence.test.mjs`)

| # | Prueba | Resultado |
|---|---|---|
| A1 | Las preguntas y correcciones van a la IA; las órdenes exactas, por reglas | PASS |
| A2 | La IA ve la conversación completa, las notas y lo pedido | PASS |
| A3 | Recuerda el contexto (historial en orden y con roles) | PASS |
| A4 | Una corrección elimina en el acto el mensaje o seguimiento a ese contacto y se guarda | PASS |
| A5 | La corrección guardada manda en preguntas futuras aunque la IA se equivoque | PASS |
| A6 | Mensaje por error y spam: con evidencia y sin próxima acción | PASS |
| A7 | No inventa (ids falsos descartados); aclaración cuando hace falta | PASS |
| V1 | Voz: habla antes de esperar al servidor (desbloqueo móvil) | PASS (revisión de código) |
| V2 | Voz en Android real / iPhone real / Windows / Mac | **NO VERIFICADO**: no hay dispositivos en este ambiente. Hay que probarlo en la Preview. |
| L1 | Calidad de respuestas del modelo en vivo con los casos de Alex | **NO VERIFICADO**: la Preview necesita el PIN del CRM y la clave de IA en Preview. |
| G1 | Sin gastos nuevos: usa la misma IA y el mismo límite de 300 consultas al mes | PASS |

Suite completa: 155 pasan. Las 2 que fallan (Brain: catálogo comercial y rutas de precio) también fallan en `main`. No son de este cambio.

## 6. Pendiente (fase 2, en orden)

1. Pruebas en vivo en la Preview con Alex (teléfono Android e iPhone) usando el guion de la sección 7.
2. Herramientas nuevas del Action Engine: buscar en internet con fuentes, leer documentos y fotos, preparar cotizaciones, consultar inventario. Cada una necesita aprobación y, en el caso de la búsqueda, puede tener costo.
3. Respuestas en streaming (que empiece a hablar antes de terminar de pensar).
4. Axira Companion independiente: convertir `crm.webmanifest` en PWA instalable (Android y escritorio). El modo flotante sobre otras apps en Android requiere app nativa con permiso de superposición. En iOS no hay ventanas flotantes: la alternativa es la app instalada y Siri Shortcuts.
5. Axira Personal: memoria personal separada por usuario (hoy la memoria es por negocio y el CRM entra con un PIN único).
6. Voz Karina en todos los navegadores (Azure o servidor propio): requiere gasto, pendiente de autorización.
7. Proveedor de IA intercambiable (OpenAI hoy). El esquema JSON es independiente del proveedor.

## 7. Guion de prueba en vivo (para Alex)

1. «¿A quién le debo dar seguimiento hoy?». Debe explicar por qué cada uno, con evidencia.
2. «No incluyas a los que solo estaban curioseando». La lista debe cambiar en el acto y reconocer la corrección.
3. «Ana solo estaba curioseando». Debe salir en «Lo que Axira recuerda» como clasificación y no volver a recomendarla.
4. Preguntar lo mismo con otras palabras («¿quién tiene ganas de comprar?»). No debe repetir la respuesta anterior palabra por palabra.
5. «¿Qué me recomiendas para la reunión con Luis?» y después «¿y qué le digo?». Debe entender que «le» es Luis.
6. «¿Cómo se hace un pastelón?». Debe contestar una pregunta personal.
7. En el teléfono: tocar «Hablar con Axira». Debe saludar con voz, oír la pregunta y dejarse interrumpir con un toque.
