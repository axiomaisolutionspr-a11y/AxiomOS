"use client";

import { useRef, useState } from "react";
import AxiraLiveFace, { type AxiraLiveFaceHandle } from "../../components/axira-live/AxiraLiveFace";
import "../../components/axira-live/axira-live.css";

// Frases reales de Axira (sesión 3 de su voz) que NO están en el video v7: la boca se escoge del audio + texto,
// igual que con la voz clonada del servidor.
const TEXTO = "Con mucho gusto te puedo orientar. Permíteme verificar esa información. Dame un momentito, por favor. "
  + "Gracias por esperar en línea. Agradezco mucho tu paciencia. Entiendo perfectamente lo que me estás diciendo.";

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
        <textarea value={frase} onChange={e => setFrase(e.target.value)} rows={3} style={{ width: "100%" }} aria-label="Frase para la voz clonada" />
      </div>
    </main>
  );
}
