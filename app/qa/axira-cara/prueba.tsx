"use client";

import { useRef, useState } from "react";
import AxiraLiveFace, { type AxiraLiveFaceHandle } from "../../components/axira-live/AxiraLiveFace";
import "../../components/axira-live/axira-live.css";

// Frases reales de Axira (sesión 3 de su voz) que NO están en el video v7: la boca se escoge del audio + texto,
// igual que con la voz clonada del servidor.
const TEXTO = "Con mucho gusto te puedo orientar. Permíteme verificar esa información. Dame un momentito, por favor. "
  + "Gracias por esperar en línea. Agradezco mucho tu paciencia. Entiendo perfectamente lo que me estás diciendo.";

// Respuestas frecuentes aprobadas (10-dic-2026): se graban en video con el método v7 (LongCat).
const RESPUESTAS: [string, string][] = [
  ["r2_que_es", "Somos AxiomAI, una empresa de Puerto Rico. Creamos el CRM con Axira, que atiende a tus clientes por llamada y WhatsApp a cualquier hora."],
  ["r3_precio", "El plan Básico cuesta nueve noventa y nueve al mes los primeros tres meses y luego diecisiete noventa y cinco. La activación es gratis y el IVU va aparte."],
  ["r4_pro", "El plan Pro cuesta veintinueve noventa y nueve al mes. Cada plan incluye dos usuarios por negocio."],
  ["r5_que_hace", "Contesto tus llamadas y tus WhatsApp, tomo los datos del cliente y te agendo las citas, aunque sea de madrugada."],
  ["r6_cita", "¡Claro! Dime qué día y a qué hora te conviene y te reservo la demostración."],
  ["r7_persona", "Con mucho gusto. Un compañero de AxiomAI te llama en breve."],
  ["r8_despedida", "Gracias por visitarnos. Aquí estoy cuando me necesites."],
];

/** Genera una respuesta con la voz clonada y la descarga (para comparar con la grabada en ChatGPT). */
async function descargar(nombre: string, texto: string, setMsg: (m: string) => void) {
  setMsg(`generando ${nombre}…`);
  const r = await fetch("/api/axira/voz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: texto, lang: "es" }) }).catch(() => null);
  if (!r?.ok) {
    const j = await r?.json().catch(() => null) as { telnyx_status?: number; telnyx_error?: string } | null;
    setMsg(`${nombre}: error ${r?.status ?? "de red"}${j?.telnyx_status ? ` (Telnyx ${j.telnyx_status}: ${j.telnyx_error ?? ""})` : ""}`);
    return;
  }
  const blob = await r.blob();
  const ext = blob.type.includes("wav") ? "wav" : "mp3";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = `${nombre}_clonada.${ext}`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  setMsg(`${nombre}: descargada (${Math.round(blob.size / 1024)} KB)`);
}

export default function AxiraCaraPrueba() {
  const face = useRef<AxiraLiveFaceHandle | null>(null);
  const [estado, setEstado] = useState("lista");
  const hablar = () => {
    const au = new Audio("/axira/live/prueba/frases.mp3");
    face.current?.follow(au, TEXTO);
    setEstado("hablando");
    au.onended = () => setEstado("lista");
    void au.play();
  };
  // Su voz CLONADA (Telnyx) diciendo una frase nueva, con la boca calculada de ese audio, como en la web.
  const [frase, setFrase] = useState("Buenas tardes, soy Axira. Con mucho gusto te puedo ayudar a programar una cita para mañana por la mañana.");
  const clonada = async () => {
    setEstado("generando voz…");
    const r = await fetch("/api/axira/voz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: frase, lang: "es" }) }).catch(() => null);
    if (!r?.ok) { setEstado(`voz del servidor: error ${r?.status ?? "de red"}`); return; }
    const blob = await r.blob();
    const au = new Audio(URL.createObjectURL(blob));
    face.current?.follow(au, frase);
    setEstado(`voz clonada OK (${Math.round(blob.size / 1024)} KB) · hablando`);
    au.onended = () => setEstado("voz clonada OK · lista");
    void au.play().catch(() => setEstado("voz clonada OK · toca de nuevo para oírla"));
  };
  const escuchar = () => { const on = estado !== "escuchando"; face.current?.listening(on); setEstado(on ? "escuchando" : "lista"); };
  return (
    <main style={{ minHeight: "100vh", background: "#040a1a", color: "#e8f3ff", display: "grid", placeItems: "center", font: "15px system-ui" }}>
      <div style={{ width: 420 }}>
        <div className="axl-stage" style={{ height: 380, borderRadius: 18 }}>
          <AxiraLiveFace ref={face} className="axl-photo axl-v4" alt="Axira" />
        </div>
        <p style={{ display: "flex", gap: 10, marginTop: 14 }}>
          <button type="button" onClick={hablar} data-qa="hablar">Hablar (voz real)</button>
          <button type="button" onClick={clonada} data-qa="clonada">Su voz clonada</button>
          <button type="button" onClick={escuchar} data-qa="escuchar">{estado === "escuchando" ? "Dejar de escuchar" : "Escuchar"}</button>
          <span data-qa="estado">{estado}</span>
        </p>
        <h3 style={{ marginTop: 18 }}>Respuestas frecuentes con su voz clonada</h3>
        <ul style={{ paddingLeft: 18 }}>
          {RESPUESTAS.map(([n, t]) => (
            <li key={n} style={{ marginBottom: 8 }}>
              <button type="button" onClick={() => void descargar(n, t, setEstado)}>Descargar {n}</button> <span style={{ opacity: 0.8 }}>{t}</span>
            </li>
          ))}
        </ul>
        <textarea value={frase} onChange={e => setFrase(e.target.value)} rows={3} style={{ width: "100%" }} aria-label="Frase para la voz clonada" />
      </div>
    </main>
  );
}
