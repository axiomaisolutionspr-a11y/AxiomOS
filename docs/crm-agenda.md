# Agenda de citas del CRM (Axira agenda demos)

- **Tabla:** `crm_appointments` (migración aditiva `database/migrations/20261202_crm_appointments.sql`). Un índice único parcial impide dos citas activas a la misma hora.
- **Horario:** lunes a viernes, 9:00 a. m. a 5:00 p. m. (hora de Puerto Rico), citas de 30 min, al menos 2 horas de aviso y hasta 60 días adelante. Se cambia en `AGENDA` (`app/lib/crm/agenda.mjs`).
- **Axira** (`/api/brain`, canales WhatsApp, web/voz, Messenger e Instagram) tiene dos herramientas:
  - `consultar_agenda(fecha, hora?)`: dice si hay espacio y, si no, da las 3 alternativas más cercanas.
  - `agendar_cita(...)`: guarda la cita con nombre y teléfono o correo. En WhatsApp usa el teléfono del chat.
  - Solo dice "quedó agendada" si la base de datos lo confirmó. El enlace del demo lo envía el equipo para esa cita.
- **CRM:** botón "📅 Agenda de citas" → `/prospectos/agenda`. Ahí se ve la agenda por día, se marca "Enlace enviado", se confirma, completa o cancela (cancelar libera el horario) y se puede agendar a mano.
- **Limitación:** Messenger e Instagram mandan a Axira solo el último mensaje, sin historial, así que en esos canales la cita puede requerir que la persona repita datos.
- **Revertir:** quitar el código (revertir el PR). La tabla puede quedarse; no afecta nada más. `DROP TABLE crm_appointments;` la elimina.
