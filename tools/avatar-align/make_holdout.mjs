// Held-out validation set: sentences, speeds and noise NOT used to tune. node make_holdout.mjs > holdout.json
import { toSpoken } from "../../app/lib/avatar-engine/spoken.mjs";
const S = [
  ["ho_cita", "es", "Buenas tardes, le habla Axira. Le llamo para confirmar su cita del jueves a las 10:30 de la mañana."],
  ["ho_garantia", "es", "La batería tiene garantía de 36 meses. Si falla, la cambiamos sin costo en cualquiera de nuestras tiendas."],
  ["ho_envio", "es", "Su pedido número 48213 salió hoy y debe llegar a Ponce entre el martes y el miércoles."],
  ["ho_pago", "es", "Puede pagar con tarjeta, ATH Móvil o en efectivo. El total es $245.60 con el IVU incluido."],
  ["ho_queja", "es", "Lamento mucho lo ocurrido, don Javier. Voy a pasarle su caso a un supervisor ahora mismo."],
  ["ho_horario", "es", "Nuestro horario es de lunes a sábado, de ocho de la mañana a seis de la tarde. Los domingos cerramos."],
  ["ho_ship_en", "en", "Your order shipped this morning and should arrive on Thursday. I can text you the tracking number."],
  ["ho_hours_en", "en", "We are open Monday through Saturday from eight to six. Can I help you with anything else?"],
  ["ho_pay_en", "en", "The total comes to $245.60 including tax. Would you like to pay by card?"],
  ["ho_mix", "es", "Perfecto, le envío el link por WhatsApp. Si necesita algo más, estamos para servirle."],
];
const out = [];
for (const [id, lang, text] of S) {
  const t = toSpoken(text, lang).text;
  out.push({ id: id + "_190", lang, text: t, rate: 190 });
  out.push({ id: id + "_145_pausas", lang, text: t, rate: 145, pauses: [{ after_word: 3, ms: 550 }] });
  out.push({ id: id + "_ruido18", lang, text: t, rate: 175, noise_db: -18 });
}
console.log(JSON.stringify(out, null, 1));
