"use client";

import { useState } from "react";

const PAPELES = [
  { quien: "Alex", lineas: ["Primero, lo básico: clientes, oportunidades, cotizaciones y seguimiento.", "Esto es Axira CRM."],
    voces: ["azure.es-PR-VictorNeural", "azure.es-DO-EmilioNeural", "azure.es-US-AlonsoNeural", "azure.es-MX-JorgeNeural"] },
  { quien: "Santa", lineas: ["¡Ay, bendito! ¡Me voy de vacaciones en enero!"],
    voces: ["azure.es-MX-CecilioNeural", "azure.es-CU-ManuelNeural", "azure.es-MX-GerardoNeural", "azure.es-PR-VictorNeural"] },
  { quien: "Robot", lineas: ["¡Santa, veinte mil mensajes!"],
    voces: ["azure.es-MX-LibertoNeural", "azure.es-CO-GonzaloNeural", "azure.es-PR-KarinaNeural", "azure.es-US-AlonsoNeural"] },
];

export default function VocesPrueba() {
  const [estado, setEstado] = useState<Record<string, string>>({});
  const oir = async (voz: string, texto: string) => {
    const k = voz + texto;
    setEstado(s => ({ ...s, [k]: "cargando…" }));
    const r = await fetch("/api/axira/voz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: texto, voz, lang: "es" }) }).catch(() => null);
    if (!r?.ok) { const j = await r?.json().catch(() => null); setEstado(s => ({ ...s, [k]: `error ${r?.status ?? ""} ${j?.telnyx_error || j?.error || ""}`.slice(0, 160) })); return; }
    const url = URL.createObjectURL(await r.blob());
    new Audio(url).play().catch(() => undefined);
    setEstado(s => ({ ...s, [k]: "sonando ▶" }));
  };
  return (
    <main style={{ maxWidth: 760, margin: "24px auto", padding: 16, fontFamily: "system-ui", color: "#e5e7eb", background: "#0b1220", borderRadius: 12 }}>
      <h1 style={{ fontSize: 22 }}>Voces para la campaña navideña (prueba)</h1>
      <p style={{ opacity: .8 }}>Voces de catálogo de Telnyx/Azure, no clonadas. Toca “Oír” y escoge una por personaje.</p>
      {PAPELES.map(p => (
        <section key={p.quien} style={{ margin: "20px 0", padding: 12, border: "1px solid #1f2a44", borderRadius: 10 }}>
          <h2 style={{ fontSize: 18, margin: "0 0 8px" }}>{p.quien}</h2>
          {p.voces.map((v, i) => (
            <div key={v} style={{ margin: "8px 0" }}>
              <strong>Opción {i + 1}</strong> <small style={{ opacity: .6 }}>{v.replace("azure.", "")}</small>
              {p.lineas.map(t => (
                <div key={t} style={{ display: "flex", gap: 8, alignItems: "center", margin: "4px 0" }}>
                  <button type="button" onClick={() => oir(v, t)} style={{ padding: "6px 12px", borderRadius: 8, border: 0, background: "#2563eb", color: "#fff", cursor: "pointer" }}>Oír</button>
                  <span style={{ fontSize: 14 }}>{t}</span>
                  <small style={{ opacity: .7 }}>{estado[v + t]}</small>
                </div>
              ))}
            </div>
          ))}
        </section>
      ))}
    </main>
  );
}
