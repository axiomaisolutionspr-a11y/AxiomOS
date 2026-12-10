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
  const escuchar = () => { const on = estado !== "escuchando"; face.current?.listening(on); setEstado(on ? "escuchando" : "lista"); };
  return (
    <main style={{ minHeight: "100vh", background: "#040a1a", color: "#e8f3ff", display: "grid", placeItems: "center", font: "15px system-ui" }}>
      <div style={{ width: 420 }}>
        <div className="axl-stage" style={{ height: 380, borderRadius: 18 }}>
          <AxiraLiveFace ref={face} className="axl-photo axl-v4" alt="Axira" />
        </div>
        <p style={{ display: "flex", gap: 10, marginTop: 14 }}>
          <button type="button" onClick={hablar} data-qa="hablar">Hablar (voz real)</button>
          <button type="button" onClick={escuchar} data-qa="escuchar">{estado === "escuchando" ? "Dejar de escuchar" : "Escuchar"}</button>
          <span data-qa="estado">{estado}</span>
        </p>
      </div>
    </main>
  );
}
