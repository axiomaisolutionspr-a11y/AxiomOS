"use client";

import { useCallback, useState } from "react";
import { usePathname } from "next/navigation";
import AxiraLive, { type AxiraAsk, primeGreeting, unlockSpeech } from "./AxiraLive";
import { AXIRA_V7 } from "./AxiraVideo7";

// Botón "Habla con Axira" para visitantes del sitio. Brain es el cerebro; Axira es la voz.
export default function AxiraLiveWeb() {
  const pathname = usePathname() || "/";
  const [open, setOpen] = useState(false);

  const ask: AxiraAsk = useCallback(async (text, history, language) => {
    const response = await fetch("/api/brain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "social", channel: "voz", language, messages: [...history, { role: "user", text }] }),
    });
    const data = await response.json().catch(() => null) as { result?: string; error?: string } | null;
    if (!response.ok || !data?.result) return { ok: false, error: data?.error || (language === "en" ? "Axira couldn't answer right now. Try again." : "Axira no pudo contestar ahora. Intenta otra vez.") };
    return { ok: true, text: data.result };
  }, []);

  // En el CRM Axira vive dentro de Axira Asiste; las páginas de conexión no la necesitan.
  if (pathname.startsWith("/prospectos") || pathname.startsWith("/conectar")) return null;

  return (
    <>
      {!open && (
        <button type="button" className="axl-launch" onClick={() => { primeGreeting(); unlockSpeech(); setOpen(true); }} aria-label="Habla con Axira, asistente virtual">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={AXIRA_V7.base} alt="" />
          <span>Habla con Axira<small>Asistente virtual · voz</small></span>
        </button>
      )}
      <AxiraLive
        open={open}
        onClose={() => setOpen(false)}
        ask={ask}
        respuestas
        subtitle="Asistente virtual · AxiomAI Solutions"
        greeting={{
          es: "¡Hola! Soy Axira, la asistente virtual de AxiomAI Solutions. ¿En qué te puedo ayudar con tu negocio?",
          en: "Hi! I'm Axira, AxiomAI Solutions' virtual assistant. How can I help your business today?",
        }}
      />
    </>
  );
}
