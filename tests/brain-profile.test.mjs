import assert from "node:assert/strict";
import test from "node:test";
import {
  UNKNOWN, detectBusinessType, detectFocus, mergeCaseProfile, profileBlockRule, profileForServer,
  profileInstruction, splitProfileBlock,
} from "../app/lib/brain-profile.mjs";

// Caso real reportado (10-dic-2026): Alcana Dispensary, Utuado. Siete interacciones.
const alcana = [
  "Hola, quiero trabajar el diagnóstico de un prospecto: Alcana Dispensary en Utuado.",
  "Es un dispensario de cannabis medicinal.",
  "El enfoque es atención al paciente y eficiencia operativa.",
  "Les llegan muchas preguntas por WhatsApp y llamadas sobre inventario y horarios.",
  "Quieren vender más, pero sobre todo atender mejor a los pacientes.",
  "Usan un sistema seed-to-sale para cumplir con la regulación.",
  "¿Qué automatizarías primero?",
];
const asConversation = (texts, profiles = []) => texts.flatMap((t, i) => [
  { role: "user", text: t },
  { role: "assistant", text: `Respuesta ${i + 1}`, profile: profiles[i] ?? null },
]);

test("respaldo por palabras: reconoce el dispensario y no cae en «Captación y ventas»", () => {
  assert.equal(detectBusinessType("Es un dispensario de cannabis medicinal."), "Dispensario de cannabis medicinal");
  assert.equal(detectBusinessType("Atendemos pacientes de cannabis"), "Dispensario de cannabis medicinal");
  const p = mergeCaseProfile(asConversation(alcana));
  assert.equal(p.businessType, "Dispensario de cannabis medicinal");
  assert.notEqual(p.focus, "Captación y ventas");
  assert.equal(p.focus, "Atención al paciente");
  assert.deepEqual(p.channels.slice(0, 2), ["WhatsApp", "Llamadas"]);
});

test("una palabra de pasada no gana: pesa lo que el cliente marca como prioridad", () => {
  assert.equal(detectFocus(["Queremos más ventas"]), "Captación y ventas");
  assert.equal(detectFocus(["Algo de ventas", "Lo principal es atender bien a los pacientes y sus recetas"]), "Atención al paciente");
  assert.equal(detectFocus(["hola"]), UNKNOWN);
  // El foco no salta de turno en turno en el caso Alcana: después de cada mensaje sigue siendo el mismo.
  for (let n = 3; n <= alcana.length; n++) assert.equal(detectFocus(alcana.slice(1, n)), "Atención al paciente", `tras ${n} mensajes`);
});

const aiProfile = { businessType: "Dispensario de cannabis medicinal", focus: "Atención al paciente", channels: ["WhatsApp"], confirmed: ["Atención al paciente y eficiencia operativa"], hypotheses: ["Alto volumen de preguntas repetidas"] };

test("lo que Brain confirmó manda y no se pierde en turnos donde no lo repite", () => {
  const profiles = [null, aiProfile, null, { businessType: null, focus: null, channels: ["Llamadas"], confirmed: [], hypotheses: [] }];
  const p = mergeCaseProfile(asConversation(alcana, profiles));
  assert.equal(p.businessType, "Dispensario de cannabis medicinal");
  assert.equal(p.focus, "Atención al paciente");
  assert.ok(p.channels.includes("WhatsApp") && p.channels.includes("Llamadas"));
  assert.equal(p.fromAi, true);
});

test("si el cliente corrige, la corrección de Brain gana", () => {
  const profiles = [aiProfile, { ...aiProfile, focus: "Eficiencia operativa" }];
  assert.equal(mergeCaseProfile(asConversation(alcana.slice(0, 2), profiles)).focus, "Eficiencia operativa");
});

test("Brain recibe el perfil confirmado y la orden de no volver a preguntarlo", () => {
  const sent = profileForServer(mergeCaseProfile(asConversation(alcana, [null, aiProfile])));
  assert.equal(sent.tipo_negocio, "Dispensario de cannabis medicinal");
  const txt = profileInstruction(sent, "es");
  assert.match(txt, /NO vuelvas a preguntar/);
  assert.match(txt, /Tipo de negocio: Dispensario de cannabis medicinal/);
  assert.match(txt, /Foco principal: Atención al paciente/);
  assert.equal(profileInstruction(null), "");
  assert.equal(profileForServer({ businessType: UNKNOWN, focus: UNKNOWN, channels: [] }), null);
});

test("el bloque <perfil_caso> se separa del texto visible y se valida", () => {
  const raw = 'Diagnóstico listo.\n<perfil_caso>{"tipo_negocio":"Dispensario de cannabis medicinal","foco":"Atención al paciente","canales":["WhatsApp","Fax"],"confirmado":["Usa seed-to-sale"],"hipotesis":[]}</perfil_caso>';
  const { text, profile } = splitProfileBlock(raw);
  assert.equal(text, "Diagnóstico listo.");
  assert.equal(profile.businessType, "Dispensario de cannabis medicinal");
  assert.deepEqual(profile.channels, ["WhatsApp"]); // «Fax» no es un canal conocido
});

test("bloque roto o cortado: no se muestra y no inventa perfil", () => {
  assert.deepEqual(splitProfileBlock("Texto\n<perfil_caso>{\"tipo_negocio\": \"Dispen"), { text: "Texto", profile: null });
  assert.equal(splitProfileBlock("Texto <perfil_caso>no es json</perfil_caso>").profile, null);
  assert.equal(splitProfileBlock('x<perfil_caso>{"tipo_negocio":"Por identificar","foco":"Ventas"}</perfil_caso>').profile.businessType, null);
  assert.equal(splitProfileBlock("Solo texto").text, "Solo texto");
});

test("la regla le pide a Brain escoger un foco de la lista y no confundir «ventas» con el objetivo", () => {
  const rule = profileBlockRule("es");
  assert.match(rule, /<perfil_caso>/);
  assert.match(rule, /Atención al paciente/);
  assert.match(rule, /No escojas "Captación y ventas" solo porque/);
});
