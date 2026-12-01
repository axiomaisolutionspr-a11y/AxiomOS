# Axira Asiste — copiloto comercial interno de AxiomOS

Estado: **en QA (rama `feat/axira-asiste-20261201`)**. No está certificado. Producción no tiene este módulo.

## Qué hace
- **Consultar con Axira** desde el panel principal, el perfil de cada cliente y cada mensaje de la conversación. Se abre un panel lateral; no se sale de la pantalla.
- **Modo consulta** (predeterminado): analiza y recomienda. **Modo redacción**: prepara borradores. Ninguno envía nada.
- **Revisar respuesta de Axira**: sobre un mensaje de la empresa explica qué pidió el cliente, qué interpretó Axira, si fue correcta, qué omitió, el riesgo, cómo corregir, qué enviar y qué hacer después. El mensaje original nunca se borra; se sugiere una aclaración.
- **Ejecución autorizada**: un borrador solo sale después de la vista previa (destinatario, canal, texto exacto, enlaces, advertencias) y de pulsar "Autorizo: enviar este mensaje". La aprobación queda ligada a la huella (hash) del texto: si se edita, hay que autorizar otra vez. Usa el mismo envío del CRM (WhatsApp 787-450-3679, ventana de 24 h, registro en la conversación).
- **Centro de Atención Comercial** (supervisión): reglas sin costo de IA. Detecta clientes esperando respuesta, molestia, demos y cotizaciones pendientes, respuestas incompletas de Axira, seguimientos vencidos y oportunidades frías. Cada caso trae prioridad (crítica, alta, media o baja), motivo, acción y evidencia. Excluye clientes "Perdido" y a quienes pidieron baja.
- **Preguntas sobre el negocio**: "¿a quién le doy seguimiento hoy?" y otras. Se manda al modelo solo la lista compacta de casos, no historiales completos.
- **Memoria de la empresa** (administrador o supervisor): servicios, precios autorizados, políticas, preguntas frecuentes, estilo y respuestas aprobadas. Solo lo **aprobado** se usa como fuente. Las correcciones generales esperan aprobación y no cambian las instrucciones de la Axira que contesta a los clientes.

## Seguridad
- Sesión y permisos validados en el servidor en cada acción. Roles: administrador, supervisor, vendedor, servicio y autorizado (matriz en `app/lib/axira-asiste/core.mjs`). Hoy el CRM tiene un solo acceso (PIN), que es administrador.
- Lo que escribe el cliente va al modelo como **dato** entre `<datos>`. Se le quitan los delimitadores, los caracteres ocultos, las tarjetas, los SSN y las claves. Los intentos de dar órdenes se marcan como alerta.
- La salida del modelo se valida con un esquema JSON estricto. Se recorta y se descartan las referencias inventadas.
- Las consultas internas nunca se envían: solo un borrador aprobado puede salir.
- Sin duplicados: reserva atómica (`status='enviando'`) y `send_key` UNIQUE. Un fallo solo se reintenta a propósito.
- **Fuera de producción solo envía a teléfonos de prueba** (`AXIRA_ASISTE_TEST_PHONES`, por defecto el del dueño).
- Aislamiento por empresa: todas las tablas y consultas usan `tenant_id` (`AXIOMOS_TENANT_ID`, por defecto `axiomai`).
- La auditoría (`axira_asiste.audit_log` y `consultations`) guarda quién, cuándo, qué cliente, qué recomendó, la huella del texto enviado, el canal, el resultado y el identificador de operación.

## Consumo y costos
- Usa la conexión de IA existente (`OPENAI_API_KEY`, modelo `OPENAI_MODEL` o `AXIRA_ASISTE_MODEL`). No crea servicios nuevos.
- Se registran los tokens de cada consulta. El costo en dólares se estima con `price_in_per_m` y `price_out_per_m` en `axira_asiste.settings` (0 hasta que se configure el precio real del modelo).
- Límite mensual por empresa (`monthly_limit`, por defecto 300), alerta al 80% e interruptor `enabled`.
- Caché de 30 minutos: la misma pregunta con el mismo contexto no se cobra dos veces.
- Una consulta típica usa unos 3,000 a 8,000 tokens de entrada y menos de 1,500 de salida.

## Relación con la rama anterior (23-nov)
Las ramas `feature/axira-asiste-copilot-qa-20261123` y `feature/axira-asiste-demo-comercial-qa-20261123` tenían un prototipo de QA. Funcionaba solo con datos escritos a mano o del demo, sin base de datos y sin envíos, y nunca se fusionó. Este módulo lo reemplaza y conserva sus principios:
- Axira Asiste (equipo) y Axira Agente (clientes) están separados.
- Esquema JSON estricto y `store:false`.
- Falla cerrado si falta la configuración.
- Opción de una clave de IA exclusiva (`AXIRA_ASISTE_OPENAI_API_KEY`) con límite de gasto propio.

Lo que el prototipo dejaba pendiente se resolvió así:
- Aislamiento por empresa con `tenant_id`.
- Lectura del historial solo desde el servidor.
- Protección de datos sensibles.
- Aprobación registrada.
- Cuota y auditoría.

## Activarlo en otra empresa (plug & play)
1. Aplicar `database/migrations/20261201_axira_asiste.sql` en su base de datos (aditivo).
2. Definir `AXIOMOS_TENANT_ID` (por ejemplo `miautopart`) y, si se quiere, `AXIRA_ASISTE_MODEL`.
3. `INSERT INTO axira_asiste.settings (tenant_id, business_name, monthly_limit) VALUES ('miautopart','Mi Autopart',300);`
4. Cargar servicios, precios autorizados y políticas en "Memoria de la empresa" y aprobarlos.
5. Probar en QA con teléfonos de prueba antes de producción.

## Restauración
- Código: revertir el PR. El módulo está aislado en `app/lib/axira-asiste/` y en `app/prospectos/simple/{AxiraAsiste.tsx,asiste-actions.ts,asiste.css}`, más 5 líneas en `CRMWorkspace.tsx`.
- Datos: `DROP SCHEMA axira_asiste CASCADE;` borra solo este módulo, sin tocar prospectos ni mensajes. Antes de aplicarlo en producción, crear una rama o respaldo de Neon.
- Pausar sin desinstalar: `UPDATE axira_asiste.settings SET enabled=false WHERE tenant_id='axiomai';`

## Manual rápido
- **Empleado:** abre un cliente, toca **Consultar con Axira**, escribe la pregunta o toca una sugerencia. Para responder, usa **Usar y editar**, ajusta el texto, **Revisar y enviar…** y confirma. Para revisar una respuesta, toca **Revisar respuesta de Axira** debajo del mensaje de la empresa.
- **Administrador:** en el panel principal, **Centro de Atención** muestra qué atender primero. En **Memoria de la empresa** carga y aprueba la información que Axira puede usar y aprueba o rechaza las correcciones.

## Pruebas
`node --test tests/axira-asiste.test.mjs` (16 pruebas): permisos, inyección, datos sensibles, conversación extensa, multicanal, validación de salida, revisión, aprobación ligada al texto, límites y consumo, Centro de Atención, envío único, reintento, aislamiento entre empresas, auditoría y memoria.

Limitaciones actuales:
- Messenger e Instagram no están en el contexto porque sus mensajes no se guardan en la base de datos.
- Usuarios y roles individuales dependen de activar la identidad comercial (`axiomos_identity`).
- El estado "entregado" depende de los webhooks de estado de Meta (pendiente).
