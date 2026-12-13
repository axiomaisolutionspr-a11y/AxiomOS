import test from "node:test";
import assert from "node:assert/strict";
import { isEmptyCall } from "../app/lib/call-signal.mjs";

test("llamadas sin conversación no cuentan como mensajes nuevos", () => {
  for (const s of [
    "No hay nada que resumir ya que la conversación solo incluye el saludo inicial del asistente y no hay detalles",
    "No hay información para resumir ya que la conversación solo incluye el saludo inicial",
    "No hay suficiente información para resumir la llamada, ya que solo se proporciona el saludo inicial del asistente",
    "No hubo una llamada realizada, solo un mensaje de bienvenida del asistente virtual Axira.",
    "No hubo llamada, solo un mensaje de bienvenida del asistente virtual Axira.",
    "La llamada fue a AxiomAI Solutions, pero el cliente no habló ni expresó su necesidad principal.",
    "La llamada fue para dar seguimiento al interés de Alex en los servicios de AxiomAI Solutions. No hubo respuesta del interlocutor, por lo que no se pudo establecer conversación.",
    "La llamada fue de AxiomAI Solutions para dar seguimiento al interés de Alex. El asistente saludó a Alex y preguntó si tenía un momento. La conversación terminó inmediatamente después de la pregunta.",
    "",
  ]) assert.equal(isEmptyCall(s), true, s);
});

test("llamadas con algo que atender siguen contando", () => {
  for (const s of [
    "La llamada fue de Alex, representante de Bienestar on Call, quien buscaba ayuda para automatizar procesos",
    "La llamada fue para obtener información sobre los servicios de AxiomAI Solutions, pero el usuario tuvo dificultades",
    "La llamada fue con un usuario que se identificó como Santa, pero no expresó claramente su necesidad principal.",
    "La llamada fue para solicitar asistencia con las llamadas y mensajes de un negocio de CRM.",
    "La llamada fue para dar seguimiento al interés de Alex Feliciano. Alex mencionó que tiene dificultades con los mensajes de WhatsApp, recibiendo entre 80 y 100 al día.",
  ]) assert.equal(isEmptyCall(s), false, s);
});
