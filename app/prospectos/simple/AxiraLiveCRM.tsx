"use client";

import { useCallback } from "react";
import AxiraLive, { type AxiraAsk } from "../../components/axira-live/AxiraLive";
import { adviceToSpeech } from "../../lib/axira-voice.mjs";
import { askBusiness } from "./asiste-actions";

// Axira en vivo dentro del CRM: conversa por voz usando Axira Asiste (lee los clientes, no envía nada).
export default function AxiraLiveCRM({ open, onClose, startFloating, onFloating }: { open: boolean; onClose: () => void; startFloating?: boolean; onFloating?: (floating: boolean) => void }) {
  const ask: AxiraAsk = useCallback(async (text, _history, language) => {
    const question = language === "en" ? `${text}\n\n(Answer in English.)` : text;
    const r = await askBusiness(question);
    if (!r.ok) return { ok: false, error: r.error };
    const speech = adviceToSpeech(r.advice);
    const shown = [r.advice.resumen, ...r.advice.recomendaciones.slice(0, 3).map(x => `• ${x.accion}`)].filter(Boolean).join("\n").replace(/\s*\((?:[MKC]\d{1,3}\s*,?\s*)+\)/g, "");
    return { ok: true, text: shown || speech, speech };
  }, []);
  return (
    <AxiraLive
      interruptible
      escucha
      startFloating={startFloating}
      onFloating={onFloating}
      open={open}
      onClose={onClose}
      ask={ask}
      subtitle="Tu copiloto comercial · CRM"
      greeting={{
        es: "Hola, soy Axira. Pregúntame a quién atender primero, qué contestarle a un cliente o cómo va el negocio.",
        en: "Hi, I'm Axira. Ask me who to help first, what to reply to a client, or how the business is doing.",
      }}
    />
  );
}
