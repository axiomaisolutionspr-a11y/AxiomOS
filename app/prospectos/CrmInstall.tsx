"use client";

import { useEffect, useState } from "react";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

// Botón "Instalar app" del CRM: registra el service worker y usa el aviso de instalación del navegador.
export default function CrmInstall() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [status, setStatus] = useState<"" | "installed" | "standalone">(() =>
    typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone) ? "standalone" : "");
  const [hint, setHint] = useState("");

  useEffect(() => {
    if (status === "standalone") return;
    navigator.serviceWorker?.register("/crm-sw.js", { scope: "/" }).catch(() => {});
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as InstallPrompt); };
    const onInstalled = () => { setPrompt(null); setStatus("installed"); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    const ua = navigator.userAgent;
    const timer = setTimeout(() => {
      if (/iPhone|iPad|iPod/.test(ua)) setHint("En iPhone: toca Compartir y luego \"Agregar a pantalla de inicio\".");
      else if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Edg/.test(ua)) setHint("En Safari (Mac): menú Archivo → \"Agregar al Dock\".");
      else if (/Firefox/.test(ua)) setHint("Firefox no instala apps. Abre el CRM en Chrome o Edge para instalarlo.");
    }, 1500);
    return () => { clearTimeout(timer); window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (status === "standalone") return null;

  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    const choice = await prompt.userChoice.catch(() => ({ outcome: "dismissed" as const }));
    if (choice.outcome === "accepted") setStatus("installed");
    setPrompt(null);
  };

  const box = { display: "flex", justifyContent: "center", alignItems: "center", gap: 10, flexWrap: "wrap" as const, padding: "14px 16px", background: "#061230", color: "#cfe3ff", font: "14px/1.4 system-ui,sans-serif", borderTop: "1px solid rgba(80,160,255,.2)" };
  if (status === "installed") return <div style={box} role="status">✅ AxiomAI CRM quedó instalado. Búscalo en el menú Inicio (Windows), en Launchpad/Aplicaciones (Mac) o en el escritorio.</div>;
  if (prompt) return <div style={box}><span>Usa el CRM como una aplicación en esta computadora.</span><button type="button" onClick={install} style={{ padding: "9px 16px", borderRadius: 10, border: 0, background: "#1d6fe8", color: "#fff", fontWeight: 700, cursor: "pointer" }}>📲 Instalar AxiomAI CRM</button></div>;
  if (hint) return <div style={box}>{hint}</div>;
  return null;
}
