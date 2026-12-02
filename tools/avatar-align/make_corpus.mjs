// Builds the QA corpus (spoken form) for gen_truth.py. node make_corpus.mjs > corpus.json
import { toSpoken } from "../../app/lib/avatar-engine/spoken.mjs";
const base = [
  ["saludo", "es", "¡Buenos días! Mi nombre es Axira, asistente virtual de AxiomAI Solutions. ¿En qué le puedo ayudar hoy?"],
  ["precio", "es", "El plan básico cuesta $9.99 los primeros tres meses y luego $17.95 mensuales, más IVU."],
  ["telefono", "es", "Para hablar con una persona, llame al 787-450-3679, de lunes a viernes."],
  ["pieza", "es", "Sí, tenemos la pieza PN-4521A disponible en la tienda de Bayamón por $1,250."],
  ["direccion", "es", "Estamos en la Calle Comercio 23, Cayey, Puerto Rico 00736. Abrimos a las 8 de la mañana."],
  ["cliente", "es", "Perfecto, señora Rodríguez. Le confirmo la cita para el martes a las tres y media de la tarde."],
  ["bilabiales", "es", "Mi mamá me preparó una buena comida. Pepe pidió papas para preparar un plato."],
  ["pregunta", "es", "¿Prefiere que le envíe la cotización por WhatsApp o por correo electrónico?"],
  ["greet_en", "en", "Good morning! My name is Axira, the virtual assistant for AxiomAI Solutions. How may I help you today?"],
  ["price_en", "en", "The Pro plan is $29.99 per month, and you can call us at 787-450-3679 anytime."],
  ["part_en", "en", "Yes, part number PN-4521A is in stock at our Bayamón store. Would you like me to reserve it?"],
  ["switch_es", "es", "Claro que sí, también puedo atenderle en inglés si lo prefiere."],
  ["switch_en", "en", "Of course. Let me check that order for you, it will only take a moment."],
];
const long = ["largo_60s", "es", "Gracias por comunicarse con AxiomAI Solutions. Le explico cómo funciona nuestro sistema. Axira contesta las llamadas y los mensajes de WhatsApp, Messenger e Instagram las veinticuatro horas. Cuando un cliente pregunta por un precio, Axira consulta el catálogo y responde con la información correcta. Si el cliente quiere hablar con una persona, Axira transfiere la llamada de inmediato. Además, el sistema le da seguimiento automático a los clientes que no contestaron, siempre dentro del horario permitido. El plan básico cuesta $9.99 los primeros tres meses, y luego $17.95 al mes. Si tiene preguntas, puede llamarnos al 787-450-3679. Con mucho gusto le preparamos una demostración para su negocio, sin compromiso. ¿Le gustaría que le separe una cita para esta semana?"];
const items = [];
for (const [id, lang, text] of base) {
  const t = toSpoken(text, lang).text;
  items.push({ id: id + "_normal", lang, text: t, rate: 165 });
  items.push({ id: id + "_rapida", lang, text: t, rate: 215 });
  items.push({ id: id + "_lenta", lang, text: t, rate: 130 });
  items.push({ id: id + "_pausas", lang, text: t, rate: 170, pauses: [{ after_word: 2, ms: 650 }, { after_word: 6, ms: 420 }] });
  items.push({ id: id + "_ruido", lang, text: t, rate: 165, noise_db: -24 });
}
items.push({ id: long[0], lang: long[1], text: toSpoken(long[2], long[1]).text, rate: 150, pauses: [{ after_word: 20, ms: 800 }, { after_word: 55, ms: 500 }] });
const longT = toSpoken(long[2], long[1]).text;
items.push({ id: "largo_120s", lang: "es", text: longT + " " + longT, rate: 140, pauses: [{ after_word: 40, ms: 1200 }, { after_word: 140, ms: 700 }] });
console.log(JSON.stringify(items, null, 1));
