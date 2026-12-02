# Agenda de citas del CRM (Axira agenda demos)

- **Tabla:** `crm_appointments` (migración aditiva `database/migrations/20261202_crm_appointments.sql`). Un índice único parcial impide dos citas activas a la misma hora.
- **Horario:** lunes a viernes, 9:00 a. m. a 5:00 p. m. (hora de Puerto Rico), citas de 30 min, al menos 2 horas de aviso y hasta 60 días adelante. Se cambia en `AGENDA` (`app/lib/crm/agenda.mjs`).
- **Axira** (`/api/brain`, canales WhatsApp, web/voz, Messenger e Instagram) tiene dos herramientas:
  - `consultar_agenda(fecha, hora?)`: dice si hay espacio y, si no, da las 3 alternativas más cercanas.
  - `agendar_cita(...)`: guarda la cita con nombre y teléfono o correo. En WhatsApp usa el teléfono del chat.
  - Solo dice "quedó agendada" si la base de datos lo confirmó. El enlace del demo lo envía el equipo para esa cita.
- **CRM:** botón "📅 Agenda de citas" → `/prospectos/agenda`: resumen (citas hoy, próximas, sin enlace enviado, agendadas por Axira), tarjeta de la próxima cita con cuenta regresiva, vistas Hoy / Semana (tocar un espacio libre para agendar) / Próximas / Historial, botones WhatsApp, "Ya envié el enlace", Confirmar, Completada, No asistió y Cancelar (libera el horario).
- **Avisos:** "Activar avisos" suena y muestra notificación 1 hora y 15 minutos antes y a la hora de cada cita, y cuando llega una cita nueva (con la página abierta; se recarga cada minuto). "⏰ Alarma en mi calendario" descarga la cita con alarmas de 1 h y 15 min para el calendario del teléfono. Correo al equipo cuando Axira agenda (si EMAIL_ENABLED=true).
- **Limitación:** Messenger e Instagram mandan a Axira solo el último mensaje, sin historial, así que en esos canales la cita puede requerir que la persona repita datos.
- **Revertir:** quitar el código (revertir el PR). La tabla puede quedarse; no afecta nada más. `DROP TABLE crm_appointments;` la elimina.

## Funciones añadidas (inspiradas en Cal.com, Calendly y Google Calendar)
- Vista **Mes** (toca un día para abrirlo en la semana) y **búsqueda** por nombre, negocio, teléfono o notas.
- **Cambiar fecha** de una cita (valida horario, anticipación y choques; conserva el envío del enlace).
- **Notas por cita** (qué preparar, qué le interesa al cliente).
- **Bloquear horario** (almuerzo, vacaciones, feriados): tabla `crm_agenda_blocks`; Axira no ofrece esos horarios.
- **Conectar con mi calendario**: suscripción privada (`/api/agenda/feed?k=…`, clave derivada del PIN) para iPhone, Google Calendar u Outlook, con alarmas 1 h y 15 min antes.
- Historial con **% de asistencia**, completadas, no asistieron y canceladas.
- Producción: ejecutar la migración completa (crea `crm_appointments` y `crm_agenda_blocks`) antes de publicar.
