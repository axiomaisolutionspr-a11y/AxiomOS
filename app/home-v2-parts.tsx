"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type Lang = "es" | "en";
type Line = { from: "in" | "out"; es: string; en: string };
type Demo = {
  id: string;
  tab: { es: string; en: string };
  channel: { es: string; en: string };
  stage: { es: string; en: string };
  next: { es: string; en: string };
  lines: Line[];
};

// Conversaciones de ejemplo por industria (ilustrativas, no son clientes reales).
const DEMOS: Demo[] = [
  {
    id: "autos",
    tab: { es: "Autopartes", en: "Auto parts" },
    channel: { es: "WhatsApp", en: "WhatsApp" },
    stage: { es: "Reservado", en: "Reserved" },
    next: { es: "Aviso de recogido", en: "Pickup alert" },
    lines: [
      { from: "in", es: "Hola, ¿tienen pastillas de freno para un Corolla 2018?", en: "Hi, do you have brake pads for a 2018 Corolla?" },
      { from: "out", es: "¡Hola! Sí, las tenemos. ¿Las quieres para recoger hoy o te las reservo para mañana?", en: "Hi! Yes, we have them. Pick up today, or should I hold them for tomorrow?" },
      { from: "in", es: "Para recoger hoy, gracias.", en: "Today, thanks." },
      { from: "out", es: "Listo, quedan reservadas a tu nombre. Te escribo cuando estén preparadas.", en: "Done, they're on hold under your name. I'll message you when they're ready." },
    ],
  },
  {
    id: "restaurante",
    tab: { es: "Restaurante", en: "Restaurant" },
    channel: { es: "Messenger", en: "Messenger" },
    stage: { es: "Reserva confirmada", en: "Booking confirmed" },
    next: { es: "Recordatorio", en: "Reminder" },
    lines: [
      { from: "in", es: "¿Tienen mesa para 6 el sábado a las 7?", en: "Do you have a table for 6 on Saturday at 7?" },
      { from: "out", es: "¡Claro! Tengo mesa para 6 el sábado a las 7:00 p.m. ¿A nombre de quién la reservo?", en: "Of course! I have a table for 6 on Saturday at 7:00 p.m. What name should I put it under?" },
      { from: "in", es: "A nombre de Carla.", en: "Carla." },
      { from: "out", es: "Reservada, Carla. El viernes te envío un recordatorio.", en: "You're booked, Carla. I'll send you a reminder on Friday." },
    ],
  },
  {
    id: "vet",
    tab: { es: "Veterinaria", en: "Vet clinic" },
    channel: { es: "Llamada", en: "Phone call" },
    stage: { es: "Cita agendada", en: "Booked" },
    next: { es: "Llamada de recordatorio", en: "Reminder call" },
    lines: [
      { from: "in", es: "Necesito una cita para vacunar a mi perrita.", en: "I need an appointment to vaccinate my dog." },
      { from: "out", es: "Con gusto. Tengo el jueves a las 9:30 a.m. o a las 4:00 p.m. ¿Cuál prefieres?", en: "Happy to help. I have Thursday at 9:30 a.m. or 4:00 p.m. Which do you prefer?" },
      { from: "in", es: "El jueves a las 4.", en: "Thursday at 4." },
      { from: "out", es: "Quedó agendada. Te llamo un día antes para recordarte.", en: "You're all set. I'll call you the day before as a reminder." },
    ],
  },
  {
    id: "hotel",
    tab: { es: "Hotel (inglés)", en: "Hotel" },
    channel: { es: "Instagram", en: "Instagram" },
    stage: { es: "Cotización enviada", en: "Quote sent" },
    next: { es: "Seguimiento en 24 h", en: "Follow-up in 24 h" },
    lines: [
      { from: "in", es: "Hi! Do you have a room for Dec 20 to 23?", en: "Hi! Do you have a room for Dec 20 to 23?" },
      { from: "out", es: "Hi! Yes, we have availability. Would you prefer an ocean view or a garden view?", en: "Hi! Yes, we have availability. Would you prefer an ocean view or a garden view?" },
      { from: "in", es: "Ocean view, please.", en: "Ocean view, please." },
      { from: "out", es: "Perfect. I just sent you the rate and a link to confirm your stay.", en: "Perfect. I just sent you the rate and a link to confirm your stay." },
    ],
  },
];

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function HeroDemo({ lang }: { lang: Lang }) {
  const [active, setActive] = useState(0);
  const [shown, setShown] = useState(1);
  const demo = DEMOS[active];
  const t = (v: { es: string; en: string }) => v[lang];

  useEffect(() => {
    if (prefersReducedMotion()) {
      const id = window.setTimeout(() => setShown(demo.lines.length), 0);
      return () => window.clearTimeout(id);
    }
    if (shown >= demo.lines.length) return;
    const id = window.setTimeout(() => setShown((n) => n + 1), shown === 1 ? 1100 : 1600);
    return () => window.clearTimeout(id);
  }, [shown, demo.lines.length]);

  const pick = (index: number) => {
    setActive(index);
    setShown(1);
  };

  const typing = shown < demo.lines.length;
  const nextFrom = typing ? demo.lines[shown].from : null;

  return (
    <div className="ax2-panel" aria-label={lang === "es" ? "Ejemplo de conversación atendida por Axira" : "Example of a conversation handled by Axira"}>
      <div className="ax2-panel-top">
        <span>AxiomOS · {lang === "es" ? "Bandeja" : "Inbox"}</span>
        <span className="ax2-live"><i />{lang === "es" ? "Axira en línea" : "Axira online"}</span>
      </div>
      <div className="ax2-tabs" role="tablist" aria-label={lang === "es" ? "Industria de ejemplo" : "Example industry"}>
        {DEMOS.map((item, index) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={index === active}
            onClick={() => pick(index)}
          >
            {t(item.tab)}
          </button>
        ))}
      </div>
      <div className="ax2-chat" aria-live="polite">
        {demo.lines.slice(0, shown).map((line, index) => (
          <p key={`${demo.id}-${index}`} className={`ax2-msg ${line.from} ax2-pop`}>
            {line[lang]}
          </p>
        ))}
        {typing && (
          <span className={`ax2-typing ${nextFrom}`} aria-hidden="true"><i /><i /><i /></span>
        )}
      </div>
      <div className="ax2-panel-stats">
        <div><small>{lang === "es" ? "Canal" : "Channel"}</small><strong>{t(demo.channel)}</strong></div>
        <div><small>{lang === "es" ? "Etapa" : "Stage"}</small><strong className="ax2-amber">{t(demo.stage)}</strong></div>
        <div><small>{lang === "es" ? "Próximo paso" : "Next step"}</small><strong>{t(demo.next)}</strong></div>
      </div>
    </div>
  );
}

const money = (value: number, lang: Lang) =>
  new Intl.NumberFormat(lang === "es" ? "es-PR" : "en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);

export function LossCalculator({ lang }: { lang: Lang }) {
  const [missed, setMissed] = useState(10);
  const [ticket, setTicket] = useState(150);
  const [rate, setRate] = useState(25);
  const es = lang === "es";

  const monthly = useMemo(() => Math.round(missed * 4.33 * (rate / 100) * ticket), [missed, rate, ticket]);
  const customers = Math.round(missed * 4.33 * (rate / 100));

  return (
    <div className="ax2-calc">
      <div className="ax2-calc-inputs">
        <label>
          <span>{es ? "Llamadas o mensajes sin contestar por semana" : "Missed calls or messages per week"}<b>{missed}</b></span>
          <input type="range" min={1} max={100} value={missed} onChange={(e) => setMissed(Number(e.target.value))} />
        </label>
        <label>
          <span>{es ? "Valor promedio de una venta" : "Average sale value"}<b>{money(ticket, lang)}</b></span>
          <input type="range" min={20} max={2000} step={10} value={ticket} onChange={(e) => setTicket(Number(e.target.value))} />
        </label>
        <label>
          <span>{es ? "De cada 100 que escriben, cuántos compran" : "Out of 100 who reach out, how many buy"}<b>{rate}%</b></span>
          <input type="range" min={5} max={80} value={rate} onChange={(e) => setRate(Number(e.target.value))} />
        </label>
      </div>
      <div className="ax2-calc-result" aria-live="polite">
        <small>{es ? "Lo que podrías estar dejando de vender al mes" : "What you could be missing each month"}</small>
        <strong>{money(monthly, lang)}</strong>
        <p>{es ? `Unos ${customers} clientes al mes y ${money(monthly * 12, lang)} al año.` : `About ${customers} customers a month and ${money(monthly * 12, lang)} a year.`}</p>
        <a className="ax2-btn ax2-btn-primary" href="#evaluacion">{es ? "Quiero recuperar esas ventas" : "I want those sales back"}</a>
        <em>{es ? "Estimado aproximado: sin contestar × % que compra × valor promedio × 4.33 semanas." : "Rough estimate: missed × % who buy × average value × 4.33 weeks."}</em>
      </div>
    </div>
  );
}

// Aparición suave al hacer scroll y brillo que sigue el cursor en las tarjetas.
export function useHomeMotion() {
  const ready = useRef(false);
  useEffect(() => {
    if (ready.current) return;
    ready.current = true;
    const root = document.querySelector<HTMLElement>(".ax2");
    if (!root) return;

    const onMove = (event: PointerEvent) => {
      const card = (event.target as HTMLElement | null)?.closest<HTMLElement>(".ax2-card");
      if (!card) return;
      const rect = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
      card.style.setProperty("--my", `${event.clientY - rect.top}px`);
    };
    root.addEventListener("pointermove", onMove);

    if (prefersReducedMotion() || !("IntersectionObserver" in window)) {
      return () => root.removeEventListener("pointermove", onMove);
    }

    root.classList.add("ax2-motion");
    const items = root.querySelectorAll<HTMLElement>(".ax2-reveal");
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            observer.unobserve(entry.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    items.forEach((item) => observer.observe(item));
    return () => {
      observer.disconnect();
      root.removeEventListener("pointermove", onMove);
    };
  }, []);
}
