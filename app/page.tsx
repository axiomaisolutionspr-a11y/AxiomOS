"use client";

import type { FormEvent } from "react";
import { useEffect, useRef, useState } from "react";
import "./home-v2.css";
import PoweredBy from "./components/PoweredBy";
import { HeroDemo, LossCalculator, useHomeMotion } from "./home-v2-parts";

const WHATSAPP_URL = "https://wa.me/17874503679";

// Carga el video solo cuando está por verse, para que la portada abra rápido.
function LazyVideo({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          if (!video.src) video.src = src;
          if (!reducedMotion) void video.play().catch(() => {});
        } else if (video.src) {
          video.pause();
        }
      },
      { rootMargin: "300px" }
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, [src]);
  return <video ref={ref} muted loop playsInline preload="none" aria-hidden="true" />;
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}


type BrainProfile = {
  businessType?: string;
  focus?: string;
  priority?: string;
  complexity?: string;
  channels?: string[];
  summary?: string;
  confirmedCount?: number;
  assessmentCount?: number;
  interactionCount?: number;
};

type BrainConversationMessage = {
  role?: "user" | "assistant";
  text?: string;
};

type BrainCase = {
  source?: string;
  query?: string;
  analysis?: string;
  profile?: BrainProfile;
  conversation?: BrainConversationMessage[];
  createdAt?: string;
};


function hasUsefulValue(value?: string) {
  const normalized = (value || "").trim().toLowerCase();

  return Boolean(
    normalized &&
      normalized !== "por identificar" &&
      normalized !== "por definir" &&
      normalized !== "no identificado" &&
      normalized !== "no definida"
  );
}

function inferBusinessType(text: string) {
  const cleaned = text.trim();

  if (!cleaned) return "Por identificar";

  const knownPatterns = [
    {
      pattern: /construcci[oó]n|contratista|maquinaria pesada|excavaci[oó]n|movimiento de tierra/i,
      label: "Construcción / maquinaria pesada",
    },
    {
      pattern: /dealer|concesionario|venta de autos|veh[ií]culos/i,
      label: "Dealer de autos",
    },
    {
      pattern: /barber[ií]a|barbero/i,
      label: "Barbería",
    },
    {
      pattern: /sal[oó]n de belleza|estilista|peluquer/i,
      label: "Salón de belleza",
    },
    {
      pattern: /restaurante|cafeter[ií]a|food truck/i,
      label: "Restaurante / alimentos",
    },
    {
      pattern: /dentista|dental|odontolog/i,
      label: "Oficina dental",
    },
    {
      pattern: /cl[ií]nica|consultorio|m[eé]dic[oa]/i,
      label: "Servicios de salud",
    },
    {
      pattern: /taller|mec[aá]nic[oa]|reparaci[oó]n de autos/i,
      label: "Taller automotriz",
    },
    {
      pattern: /real estate|bienes ra[ií]ces|corredor|realtor/i,
      label: "Bienes raíces",
    },
  ];

  const known = knownPatterns.find(({ pattern }) => pattern.test(cleaned));
  if (known) return known.label;

  const explicitPatterns = [
    /(?:tengo|manejo|opero|dirijo|somos)\s+(?:una?|el|la)?\s*(?:compañ[ií]a|empresa|negocio)\s+(?:de|dedicad[oa]\s+a)\s+([^\n.!?]{3,90})/i,
    /mi\s+(?:compañ[ií]a|empresa|negocio)\s+(?:es|se\s+dedica)\s+(?:a|al|a\s+la|de)?\s*([^\n.!?]{3,90})/i,
  ];

  for (const pattern of explicitPatterns) {
    const match = cleaned.match(pattern);
    if (match?.[1]) {
      const label = match[1].trim().replace(/\s+/g, " ");
      return label.charAt(0).toUpperCase() + label.slice(1);
    }
  }

  return "Por identificar";
}

function inferFocus(text: string) {
  if (/conseguir\s+(?:m[aá]s\s+)?clientes|captar\s+(?:m[aá]s\s+)?clientes|atraer\s+(?:m[aá]s\s+)?clientes|prospect|ventas|cotizaci[oó]n|lead/i.test(text)) {
    return "Captación y ventas";
  }

  if (/pierdo\s+llamadas|llamadas?\s+perdidas?|no\s+puedo\s+contestar|responder\s+llamadas|whatsapp|mensaje|atenci[oó]n al cliente|responder consultas/i.test(text)) {
    return "Atención al cliente";
  }

  if (/cita|reserva|agenda|calendario/i.test(text)) {
    return "Atención y citas";
  }

  if (/inventario|veh[ií]culo|producto disponible/i.test(text)) {
    return "Inventario y seguimiento";
  }

  if (/orden|solicitud|pedido/i.test(text)) {
    return "Órdenes y solicitudes";
  }

  if (/seguimiento|recordatorio|follow.?up/i.test(text)) {
    return "Seguimiento de clientes";
  }

  return "Por identificar";
}

function inferChannels(text: string) {
  const channelPatterns = [
    { pattern: /whatsapp/i, label: "WhatsApp" },
    { pattern: /llamada|tel[eé]fono|telefon[ií]a/i, label: "Llamadas" },
    { pattern: /instagram/i, label: "Instagram" },
    { pattern: /facebook/i, label: "Facebook" },
    { pattern: /p[aá]gina web|sitio web|\bweb\b/i, label: "Página web" },
    { pattern: /correo|email|e-mail/i, label: "Correo" },
    { pattern: /formulario/i, label: "Formularios" },
    { pattern: /crm/i, label: "CRM" },
    { pattern: /google calendar|outlook|calendly|calendario/i, label: "Calendario" },
  ];

  const detected = channelPatterns
    .filter(({ pattern }) => pattern.test(text))
    .map(({ label }) => label);

  if (
    /redes sociales/i.test(text) &&
    !detected.some((label) => label === "Instagram" || label === "Facebook")
  ) {
    detected.push("Redes sociales");
  }

  return [...new Set(detected)];
}

function extractLevelFromAnalysis(analysis: string, label: "Prioridad" | "Complejidad") {
  if (!analysis.trim()) return "Por definir";

  const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`${escapedLabel}\\s*[:\\-–—]\\s*(alta|media|baja)`, "i"),
    new RegExp(`#{1,4}\\s*${escapedLabel}\\s*\\n+\\s*(alta|media|baja)`, "i"),
    new RegExp(`\\*\\*${escapedLabel}\\*\\*\\s*[:\\-–—]?\\s*(alta|media|baja)`, "i"),
  ];

  for (const pattern of patterns) {
    const match = analysis.match(pattern);
    if (match?.[1]) {
      const normalized = match[1].toLowerCase();
      return normalized.charAt(0).toUpperCase() + normalized.slice(1);
    }
  }

  return "Por definir";
}

function extractDiagnosticSummary(analysis: string) {
  const cleaned = analysis.replace(/\r/g, "").trim();
  if (!cleaned) return "";

  const lines = cleaned.split("\n");
  const diagnosticIndex = lines.findIndex((line) =>
    /^#{0,4}\s*diagn[oó]stico\s*:?\s*$/i.test(line.trim())
  );

  const start = diagnosticIndex >= 0 ? diagnosticIndex + 1 : 0;
  const parts: string[] = [];

  for (let index = start; index < lines.length; index += 1) {
    const line = lines[index].trim();

    if (!line) {
      if (parts.length > 0) break;
      continue;
    }

    if (/^#{1,4}\s+/.test(line) && parts.length > 0) break;
    if (/^(automatizaci[oó]n|soluci[oó]n recomendada|prioridad|complejidad|impacto esperado|implementaci[oó]n|pr[oó]ximos pasos)/i.test(line) && parts.length > 0) break;

    parts.push(
      line
        .replace(/^[-•]\s*/, "")
        .replace(/^#{1,4}\s*/, "")
        .replace(/\*\*/g, "")
        .trim()
    );

    if (parts.join(" ").length >= 420) break;
  }

  const summary = parts.join(" ").replace(/\s+/g, " ").trim();
  return summary.length > 500 ? `${summary.slice(0, 497).trimEnd()}...` : summary;
}

export default function Home() {
  const [evaluationMessage, setEvaluationMessage] = useState("");
  const [brainQuery, setBrainQuery] = useState("");
  const [brainAnalysis, setBrainAnalysis] = useState("");
  const [brainProfile, setBrainProfile] = useState<BrainProfile | null>(null);
  const [brainConversation, setBrainConversation] = useState<
    BrainConversationMessage[]
  >([]);
  const [brainCreatedAt, setBrainCreatedAt] = useState("");
  const [cameFromBrain, setCameFromBrain] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [language, setLanguage] = useState<"es" | "en">("es");

  const isEnglish = language === "en";
  const t = (es: string, en: string) => (isEnglish ? en : es);

  useEffect(() => {
    try {
      const savedLanguage = localStorage.getItem("axiomai_site_language");
      if (savedLanguage === "en" || savedLanguage === "es") {
        setLanguage(savedLanguage);
        document.documentElement.lang = savedLanguage;
      } else {
        document.documentElement.lang = "es";
      }
    } catch {
      document.documentElement.lang = "es";
    }
  }, []);

  function changeLanguage(nextLanguage: "es" | "en") {
    setLanguage(nextLanguage);
    document.documentElement.lang = nextLanguage;

    try {
      localStorage.setItem("axiomai_site_language", nextLanguage);
    } catch {
      // Si el navegador bloquea localStorage, el selector sigue funcionando.
    }

    setFormError("");

    if (cameFromBrain) {
      const spanishWithQuery = brainQuery
        ? `Quiero implementar una solución para este caso analizado por AxiomOS Brain:\n\n${brainQuery}`
        : "Quiero implementar una solución basada en el análisis realizado por AxiomOS Brain.";
      const englishWithQuery = brainQuery
        ? `I want to implement a solution for this case analyzed by AxiomOS Brain:\n\n${brainQuery}`
        : "I want to implement a solution based on the analysis performed by AxiomOS Brain.";

      setEvaluationMessage((current) => {
        if (
          current === spanishWithQuery ||
          current === englishWithQuery ||
          current === "Quiero implementar una solución basada en el análisis realizado por AxiomOS Brain." ||
          current === "I want to implement a solution based on the analysis performed by AxiomOS Brain."
        ) {
          return nextLanguage === "en" ? englishWithQuery : spanishWithQuery;
        }

        return current;
      });
    }
  }

  useEffect(() => {
    try {
      const storedCase = sessionStorage.getItem("axiomai_brain_case");

      if (!storedCase) {
        return;
      }

      const parsedCase = JSON.parse(storedCase) as BrainCase;

      const query =
        typeof parsedCase.query === "string"
          ? parsedCase.query.trim()
          : "";

      const analysis =
        typeof parsedCase.analysis === "string"
          ? parsedCase.analysis.trim()
          : "";

      const profile =
        parsedCase.profile && typeof parsedCase.profile === "object"
          ? parsedCase.profile
          : null;

      const conversation = Array.isArray(parsedCase.conversation)
        ? parsedCase.conversation
            .filter(
              (item) =>
                item &&
                (item.role === "user" || item.role === "assistant") &&
                typeof item.text === "string"
            )
            .map((item) => ({
              role: item.role,
              text: item.text?.trim() || "",
            }))
            .filter((item) => item.text)
        : [];

      const createdAt =
        typeof parsedCase.createdAt === "string"
          ? parsedCase.createdAt.trim()
          : "";

      const initialQuery =
        query ||
        conversation.find((item) => item.role === "user")?.text ||
        "";

      if (!initialQuery && !analysis && !profile) {
        return;
      }

      setBrainQuery(initialQuery);
      setBrainAnalysis(analysis);
      setBrainProfile(profile);
      setBrainConversation(conversation);
      setBrainCreatedAt(createdAt);
      setCameFromBrain(true);

      let preferredLanguage: "es" | "en" = "es";
      try {
        preferredLanguage =
          localStorage.getItem("axiomai_site_language") === "en" ? "en" : "es";
      } catch {
        preferredLanguage = "es";
      }

      if (initialQuery) {
        setEvaluationMessage(
          preferredLanguage === "en"
            ? `I want to implement a solution for this case analyzed by AxiomOS Brain:\n\n${initialQuery}`
            : `Quiero implementar una solución para este caso analizado por AxiomOS Brain:\n\n${initialQuery}`
        );
      } else {
        setEvaluationMessage(
          preferredLanguage === "en"
            ? "I want to implement a solution based on the analysis performed by AxiomOS Brain."
            : "Quiero implementar una solución basada en el análisis realizado por AxiomOS Brain."
        );
      }
    } catch (error) {
      console.error(
        "No se pudo recuperar el análisis de AxiomOS Brain:",
        error
      );
    }
  }, []);

  useEffect(() => {
    const shouldOpenEvaluation =
      window.location.hash.toLowerCase() === "#evaluacion";

    const timer = window.setTimeout(() => {
      if (shouldOpenEvaluation) {
        document.getElementById("evaluacion")?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
        return;
      }

      window.scrollTo({
        top: 0,
        left: 0,
        behavior: "auto",
      });
    }, 120);

    return () => window.clearTimeout(timer);
  }, []);

  const brainUserContext = brainConversation
    .filter((item) => item.role === "user" && item.text?.trim())
    .map((item, index) => `${index + 1}. ${item.text?.trim()}`)
    .join("\n");

  const brainSourceText = [brainQuery, brainUserContext]
    .filter(Boolean)
    .join("\n");

  const fallbackBusinessType = inferBusinessType(brainSourceText);
  const fallbackFocus = inferFocus(brainSourceText);
  const fallbackChannels = inferChannels(brainSourceText);
  const fallbackPriority = extractLevelFromAnalysis(brainAnalysis, "Prioridad");
  const fallbackComplexity = extractLevelFromAnalysis(
    brainAnalysis,
    "Complejidad"
  );
  const fallbackSummary = extractDiagnosticSummary(brainAnalysis);

  const effectiveBusinessType = hasUsefulValue(brainProfile?.businessType)
    ? brainProfile?.businessType?.trim() || "Por identificar"
    : fallbackBusinessType;

  const effectiveFocus = hasUsefulValue(brainProfile?.focus)
    ? brainProfile?.focus?.trim() || "Por identificar"
    : fallbackFocus;

  const profileChannels = Array.isArray(brainProfile?.channels)
    ? brainProfile.channels.filter(
        (channel) => typeof channel === "string" && channel.trim()
      )
    : [];

  const effectiveChannels =
    profileChannels.length > 0 ? profileChannels : fallbackChannels;

  const effectivePriority = hasUsefulValue(brainProfile?.priority)
    ? brainProfile?.priority?.trim() || "Por definir"
    : fallbackPriority;

  const effectiveComplexity = hasUsefulValue(brainProfile?.complexity)
    ? brainProfile?.complexity?.trim() || "Por definir"
    : fallbackComplexity;

  const effectiveSummary =
    (brainProfile?.summary || "").trim() || fallbackSummary;

  const confirmedCount = [
    hasUsefulValue(effectiveBusinessType),
    hasUsefulValue(effectiveFocus),
    effectiveChannels.length > 0,
  ].filter(Boolean).length;

  const assessmentCount = [
    hasUsefulValue(effectivePriority),
    hasUsefulValue(effectiveComplexity),
  ].filter(Boolean).length;

  const effectiveInteractionCount =
    typeof brainProfile?.interactionCount === "number"
      ? brainProfile.interactionCount
      : Math.max(
          brainConversation.filter((item) => item.role === "user").length,
          brainQuery ? 1 : 0
        );

  const brainChannels = effectiveChannels.join(", ");

  const brainProfileStatus = `${confirmedCount}/3 datos confirmados • ${assessmentCount}/2 evaluaciones Brain`;

  // Mantiene el contexto útil de Brain, pero evita enviar cargas excesivamente grandes
  // al servicio de formularios.
  const safeBrainQuery = brainQuery.slice(0, 1200);
  const safeBrainSummary = effectiveSummary.slice(0, 1200);
  const safeBrainUserContext = brainUserContext.slice(0, 2500);
  const safeBrainAnalysis = brainAnalysis.slice(0, 3500);

  async function handleEvaluationSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (formSubmitting) {
      return;
    }

    setFormSubmitting(true);
    setFormError("");

    const form = event.currentTarget;
    const formData = new FormData(form);
    const payload = Object.fromEntries(formData.entries()) as Record<
      string,
      FormDataEntryValue
    >;

    // Cada envío recibe un identificador único para poder rastrearlo
    // fácilmente en el correo y diferenciar pruebas nuevas de correos viejos.
    const submissionId = `AX-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)
      .toUpperCase()}`;

    payload.id_solicitud = submissionId;
    payload.fecha_envio_cliente = new Date().toISOString();

    // _next solo aplica al envío HTML tradicional. En AJAX controlamos
    // nosotros la redirección y solo mostramos "Solicitud recibida"
    // cuando FormSubmit confirma que aceptó el envío.
    delete payload._next;

    try {

      // =====================================================
      // 1. GUARDAR PROSPECTO EN AXIOMOS CRM / NEON
      // =====================================================

      const crmResponse = await fetch("/api/prospectos-web", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
      });

      const crmData = (await crmResponse
        .json()
        .catch(() => null)) as
        | {
            ok?: boolean;
            error?: string;
            prospectId?: string;
          }
        | null;

      if (!crmResponse.ok || !crmData?.ok) {
        throw new Error(
          crmData?.error ||
            t(
              "No pudimos registrar el caso en AxiomOS CRM.",
              "We could not register the case in AxiomOS CRM."
            )
        );
      }

      console.log(
        "AxiomOS CRM: prospecto guardado.",
        crmData.prospectId
      );

      // =====================================================
      // 2. ENVIAR EMAIL DE LA SOLICITUD
      // =====================================================

      const response = await fetch(
        "https://formsubmit.co/ajax/axiomaisolutionspr@gmail.com",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(payload),
        }
      );

      const data = (await response.json().catch(() => null)) as
        | { success?: boolean; message?: string }
        | null;

      if (!response.ok || !data?.success) {
        throw new Error(
          data?.message ||
            t(
              `El servicio de formularios respondió con código ${response.status}.`,
              `The form service responded with status code ${response.status}.`
            )
        );
      }

      try {
        sessionStorage.removeItem("axiomai_brain_case");
      } catch {
        // Si el navegador bloquea sessionStorage, no impedimos el envío.
      }

      window.location.href = `/gracias?id=${encodeURIComponent(
        submissionId
      )}`;
    } catch (error) {
      console.error("No se pudo enviar la evaluación:", error);

      setFormError(
        error instanceof Error && error.message
          ? error.message
          : t(
              "No pudimos confirmar el envío. Intenta nuevamente en unos segundos.",
              "We could not confirm the submission. Please try again in a few seconds."
            )
      );
    } finally {
      setFormSubmitting(false);
    }
  }


  const [menuOpen, setMenuOpen] = useState(false);
  useHomeMotion();

  useEffect(() => {
    document.body.dataset.home = "v2";
    return () => {
      delete document.body.dataset.home;
    };
  }, []);

  const navLinks = [
    { href: "#producto", label: t("Producto", "Product") },
    { href: "#industrias", label: t("Industrias", "Industries") },
    { href: "/robotics", label: t("Robótica", "Robotics") },
    { href: "#precios", label: t("Precios", "Pricing") },
    { href: "/brain", label: "Brain" },
  ];

  const services = [
    {
      title: t("Recepción con IA", "AI receptionist"),
      text: t(
        "Axira contesta llamadas, entiende lo que el cliente necesita y, si pide una persona, te la transfiere.",
        "Axira answers calls, understands what the customer needs and transfers to a person when asked."
      ),
      icon: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
    },
    {
      title: t("WhatsApp y redes", "WhatsApp & social"),
      text: t(
        "Responde en segundos por WhatsApp y Messenger, de día y de noche, en español o inglés.",
        "Replies in seconds on WhatsApp and Messenger, day and night, in Spanish or English."
      ),
      icon: "M21 12a8 8 0 0 1-11.8 7L4 20l1.1-4.9A8 8 0 1 1 21 12Z",
    },
    {
      title: t("CRM con seguimiento", "CRM with follow-up"),
      text: t(
        "Cada conversación se convierte en un prospecto con etapa, notas y próxima acción. Nada se pierde en un chat.",
        "Every conversation becomes a lead with a stage, notes and next step. Nothing gets lost in a chat."
      ),
      icon: "M4 5h16v14H4zM4 10h16M9 10v9",
    },
    {
      title: t("Automatización", "Automation"),
      text: t(
        "Recordatorios, citas y mensajes de seguimiento que se mueven solos, con tu aprobación cuando la quieras.",
        "Reminders, appointments and follow-ups that run on their own, with your approval when you want it."
      ),
      icon: "M13 2 4 14h7l-1 8 9-12h-7z",
    },
    {
      title: t("Software a la medida", "Custom software"),
      text: t(
        "Paneles, integraciones y un CRM hecho para cómo trabaja tu negocio, no al revés.",
        "Dashboards, integrations and a CRM built around how your business works, not the other way around."
      ),
      icon: "m8 6-6 6 6 6M16 6l6 6-6 6",
    },
  ];

  const steps = [
    {
      icon: "M21 12a8 8 0 0 1-11.8 7L4 20l1.1-4.9A8 8 0 1 1 21 12ZM8.5 11h.01M12 11h.01M15.5 11h.01",
      title: t("Axira contesta", "Axira answers"),
      text: t(
        "Llamadas y mensajes atendidos al momento, 24/7. Tu cliente nunca se queda esperando.",
        "Calls and messages handled instantly, 24/7. Your customer is never left waiting."
      ),
    },
    {
      icon: "M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3ZM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6",
      title: t("El CRM organiza", "The CRM organizes"),
      text: t(
        "El prospecto queda guardado con su información, su etapa y lo próximo que hay que hacer.",
        "The lead is saved with its details, its stage and what needs to happen next."
      ),
    },
    {
      icon: "M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4 12 14l-3-3",
      title: t("El seguimiento cierra", "Follow-up closes"),
      text: t(
        "Axira le da seguimiento hasta la cita o la venta. Tú te enfocas en atender y cerrar.",
        "Axira follows up until the appointment or sale. You focus on serving and closing."
      ),
    },
  ];

  const industries = [
    { icon: "M5 17h14M6 17l1.5-5h9L18 17M7 17v2M17 17v2M8 9l1-3h6l1 3", title: t("Dealers y autopartes", "Dealers & auto parts"), text: t("Cotizaciones, piezas y citas de servicio.", "Quotes, parts and service appointments.") },
    { icon: "M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 2-2 6 0 8v10", title: t("Restaurantes", "Restaurants"), text: t("Reservas, pedidos y preguntas frecuentes.", "Reservations, orders and FAQs.") },
    { icon: "M2 13a4 4 0 1 0 8 0 4 4 0 0 0-8 0ZM14 13a4 4 0 1 0 8 0 4 4 0 0 0-8 0ZM10 13h4M2 13l2-6M22 13l-2-6", title: t("Ópticas", "Optical stores"), text: t("Citas de examen y aviso de espejuelos listos.", "Eye exam bookings and pickup alerts.") },
    { icon: "M8 7a2 2 0 1 0 0-.01M16 7a2 2 0 1 0 0-.01M5 12a2 2 0 1 0 0-.01M19 12a2 2 0 1 0 0-.01M12 13c-3 0-5 3-5 5a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2c0-2-2-5-5-5Z", title: t("Veterinarias", "Veterinary clinics"), text: t("Citas, vacunas y recordatorios.", "Appointments, vaccines and reminders.") },
    { icon: "M3 20V7M3 14h18v6M21 14v-2a3 3 0 0 0-3-3h-7v5M7 11a1.5 1.5 0 1 0 0-.01", title: t("Hoteles", "Hotels"), text: t("Disponibilidad y atención al huésped 24/7.", "Availability and 24/7 guest service.") },
    { icon: "M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M8 8h3M8 12h3M8 16h3M3 21h18", title: t("Oficinas profesionales", "Professional offices"), text: t("Recepción, filtrado de llamadas y agenda.", "Reception, call screening and scheduling.") },
  ];

  const faqs = [
    {
      q: t("¿Axira habla español e inglés?", "Does Axira speak Spanish and English?"),
      a: t(
        "Sí. Atiende en español y en inglés, según el idioma en que le escriba o le hable tu cliente.",
        "Yes. She answers in Spanish or English, depending on how your customer writes or speaks."
      ),
    },
    {
      q: t("¿Qué pasa si el cliente quiere hablar con una persona?", "What if the customer wants to talk to a person?"),
      a: t(
        "Axira le transfiere la llamada a la persona de tu equipo que tú decidas.",
        "Axira transfers the call to whoever on your team you choose."
      ),
    },
    {
      q: t("¿Pueden adaptar el CRM a mi negocio?", "Can you tailor the CRM to my business?"),
      a: t(
        "Sí. Empezamos con el plan que necesitas y, si tu operación lo pide, creamos funciones y paneles a la medida.",
        "Yes. We start with the plan you need and, if your operation calls for it, we build custom features and dashboards."
      ),
    },
    {
      q: t("¿Cuánto cuesta empezar?", "How much does it cost to start?"),
      a: t(
        "La activación es gratis. El plan Básico está en $9.99 al mes los primeros 3 meses (IVU aparte).",
        "Activation is free. The Basic plan is $9.99 a month for the first 3 months (sales tax not included)."
      ),
    },
  ];

  return (
    <main className="ax2">
      <header className="ax2-header">
        <nav className="ax2-shell ax2-nav" aria-label={t("Navegación principal", "Main navigation")}>
          <a className="ax2-brand" href="#top" aria-label="AxiomAI Solutions">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/axiomai-logo-header.webp" alt="" width={52} height={39} />
            <span>AxiomAI <b>Solutions</b></span>
          </a>

          <button
            type="button"
            className="ax2-menu-btn"
            aria-expanded={menuOpen}
            aria-controls="ax2-menu"
            aria-label={menuOpen ? t("Cerrar menú", "Close menu") : t("Abrir menú", "Open menu")}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <Icon d={menuOpen ? "M6 6l12 12M18 6 6 18" : "M4 7h16M4 12h16M4 17h16"} />
          </button>

          <div id="ax2-menu" className={`ax2-menu${menuOpen ? " is-open" : ""}`}>
            <div className="ax2-links">
              {navLinks.map((link) => (
                <a key={link.href} href={link.href} onClick={() => setMenuOpen(false)}>
                  {link.label}
                </a>
              ))}
            </div>
            <div className="ax2-actions">
              <div className="ax2-lang" role="group" aria-label={t("Idioma", "Language")}>
                <button type="button" aria-pressed={!isEnglish} onClick={() => changeLanguage("es")}>ES</button>
                <button type="button" aria-pressed={isEnglish} onClick={() => changeLanguage("en")}>EN</button>
              </div>
              <a className="ax2-btn ax2-btn-primary ax2-btn-sm" href="#evaluacion" onClick={() => setMenuOpen(false)}>
                {t("Agenda un demo", "Book a demo")}
              </a>
            </div>
          </div>
        </nav>
      </header>

      <section className="ax2-hero" id="top">
        <div className="ax2-shell ax2-hero-grid">
          <div className="ax2-hero-copy">
            <span className="ax2-pill">{t("Hecho en Puerto Rico · Español e inglés", "Made in Puerto Rico · Spanish & English")}</span>
            <h1>
              {t("No pierdas otro cliente", "Never lose another customer")}
              <span>{t(" por no contestar a tiempo.", " to a missed reply.")}</span>
            </h1>
            <p className="ax2-lead">
              {t(
                "Axira, nuestra asistente con IA, contesta tus llamadas y tu WhatsApp 24/7, guarda cada prospecto en tu CRM y le da seguimiento hasta la cita o la venta.",
                "Axira, our AI assistant, answers your calls and WhatsApp 24/7, saves every lead in your CRM and follows up until the appointment or sale."
              )}
            </p>
            <div className="ax2-cta-row">
              <a className="ax2-btn ax2-btn-primary" href="#evaluacion">{t("Agenda un demo gratis", "Book a free demo")}</a>
              <a className="ax2-btn ax2-btn-ghost" href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
                {t("Escríbele a Axira por WhatsApp", "Message Axira on WhatsApp")} →
              </a>
            </div>
            <ul className="ax2-trust">
              <li>{t("Activación gratis", "Free activation")}</li>
              <li>{t("Atención 24/7", "24/7 coverage")}</li>
              <li>{t("Desde $9.99/mes", "From $9.99/mo")}</li>
            </ul>
          </div>

          <HeroDemo lang={language} />
        </div>
      </section>

      <section className="ax2-strip" aria-label={t("Canales conectados", "Connected channels")}>
        <div className="ax2-shell ax2-strip-inner">
          <span>{t("Todo en un solo lugar:", "All in one place:")}</span>
          <strong>{t("Llamadas", "Calls")}</strong>
          <strong>WhatsApp</strong>
          <strong>Messenger</strong>
          <strong>Instagram</strong>
          <strong>{t("Formularios web", "Web forms")}</strong>
          <strong>{t("Agenda", "Calendar")}</strong>
        </div>
      </section>

      <section className="ax2-section" id="producto">
        <div className="ax2-shell">
          <div className="ax2-head ax2-reveal">
            <span className="ax2-kicker">{t("Lo que hacemos", "What we do")}</span>
            <h2>{t("Menos tareas sueltas. Más negocio conectado.", "Fewer loose ends. A more connected business.")}</h2>
            <p>{t("Conectamos llamadas, WhatsApp, formularios y seguimiento en un solo flujo, para que tu equipo responda más rápido y no se le escape ninguna oportunidad.", "We connect calls, WhatsApp, forms and follow-up into one flow, so your team responds faster and never misses an opportunity.")}</p>
          </div>
          <div className="ax2-grid ax2-grid-3 ax2-reveal">
            {services.map((service) => (
              <article className="ax2-card" key={service.title}>
                <span className="ax2-icon"><Icon d={service.icon} /></span>
                <h3>{service.title}</h3>
                <p>{service.text}</p>
              </article>
            ))}
            <a className="ax2-card ax2-card-link" href="#evaluacion">
              <h3>{t("¿No sabes por dónde empezar?", "Not sure where to start?")}</h3>
              <p>{t("Te hacemos un diagnóstico gratis y te decimos qué automatizar primero.", "We'll run a free assessment and tell you what to automate first.")}</p>
              <span className="ax2-arrow">{t("Pedir diagnóstico", "Get an assessment")} →</span>
            </a>
          </div>
        </div>
      </section>

      <section className="ax2-section ax2-alt" id="como-funciona">
        <div className="ax2-shell">
          <div className="ax2-head ax2-reveal">
            <span className="ax2-kicker">{t("Cómo funciona", "How it works")}</span>
            <h2>{t("Del primer mensaje a la venta, sin que se te escape nadie.", "From first message to sale, without losing anyone.")}</h2>
          </div>
          <ol className="ax2-grid ax2-grid-3 ax2-steps ax2-reveal">
            {steps.map((step) => (
              <li className="ax2-card ax2-step" key={step.title}>
                <span className="ax2-step-icon"><Icon d={step.icon} /></span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="ax2-section" id="calculadora">
        <div className="ax2-shell">
          <div className="ax2-head ax2-reveal">
            <span className="ax2-kicker">{t("Calculadora", "Calculator")}</span>
            <h2>{t("¿Cuánto te cuesta no contestar a tiempo?", "What does a missed reply cost you?")}</h2>
            <p>{t("Mueve los valores y mira un estimado de lo que podrías estar dejando de vender cada mes.", "Move the sliders to see an estimate of what you could be missing every month.")}</p>
          </div>
          <div className="ax2-reveal">
            <LossCalculator lang={language} />
          </div>
        </div>
      </section>

      <section className="ax2-section ax2-alt">
        <div className="ax2-shell ax2-split ax2-reveal">
          <div className="ax2-split-copy">
            <span className="ax2-kicker">{t("Pruébala tú mismo", "Try it yourself")}</span>
            <h2>{t("No te lo contamos. Escríbele a Axira.", "Don't take our word for it. Message Axira.")}</h2>
            <p>{t("La mejor demostración es la real: escríbele por WhatsApp y mira cómo te atiende, te agenda y te da seguimiento.", "The best demo is the real thing: message her on WhatsApp and see how she helps, books and follows up.")}</p>
            <div className="ax2-cta-row">
              <a className="ax2-btn ax2-btn-whatsapp" href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">{t("Escribir por WhatsApp", "Message on WhatsApp")}</a>
              <a className="ax2-btn ax2-btn-ghost" href="tel:+17874503679">(787) 450-3679</a>
            </div>
          </div>
          <div className="ax2-try">
            <div className="ax2-card ax2-card-sm ax2-industry">
              <span className="ax2-icon"><Icon d="M21 12a8 8 0 0 1-11.8 7L4 20l1.1-4.9A8 8 0 1 1 21 12Z" /></span>
              <h3>WhatsApp</h3>
              <p>{t("Te contesta en segundos, de día y de noche, en español o inglés.", "Replies in seconds, day and night, in Spanish or English.")}</p>
            </div>
            <div className="ax2-card ax2-card-sm ax2-industry">
              <span className="ax2-icon"><Icon d="M4 5h16v14H4zM4 10h16M9 10v9" /></span>
              <h3>{t("Directo a tu CRM", "Straight to your CRM")}</h3>
              <p>{t("Cada conversación queda guardada con su etapa y su próximo paso.", "Every conversation is saved with its stage and next step.")}</p>
            </div>
            <div className="ax2-card ax2-card-sm ax2-industry">
              <span className="ax2-icon"><Icon d="M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4 12 14l-3-3" /></span>
              <h3>{t("Seguimiento automático", "Automatic follow-up")}</h3>
              <p>{t("Si el cliente no contesta, Axira le escribe de nuevo en el momento correcto.", "If the customer goes quiet, Axira follows up at the right time.")}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="ax2-section" id="industrias">
        <div className="ax2-shell">
          <div className="ax2-head ax2-reveal">
            <span className="ax2-kicker">{t("Industrias", "Industries")}</span>
            <h2>{t("Configurado para cómo trabaja tu negocio.", "Set up for the way your business works.")}</h2>
          </div>
          <div className="ax2-grid ax2-grid-3 ax2-reveal">
            {industries.map((industry) => (
              <article className="ax2-card ax2-card-sm ax2-industry" key={industry.title}>
                <span className="ax2-icon"><Icon d={industry.icon} /></span>
                <h3>{industry.title}</h3>
                <p>{industry.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="ax2-section ax2-alt" id="brain">
        <div className="ax2-shell ax2-split ax2-split-rev ax2-reveal">
          <div className="ax2-media ax2-media-brain">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/axiomos-brain-neon.png" alt={t("AxiomOS Brain", "AxiomOS Brain")} loading="lazy" />
          </div>
          <div className="ax2-split-copy">
            <span className="ax2-kicker">AxiomOS Brain</span>
            <h2>{t("Descubre en minutos qué estás perdiendo.", "Find out in minutes what you're missing.")}</h2>
            <p>{t("Cuéntale a Brain cómo atiendes hoy a tus clientes. Te da un diagnóstico gratis de dónde se te escapan oportunidades y qué automatizar primero.", "Tell Brain how you handle customers today. It gives you a free assessment of where opportunities slip away and what to automate first.")}</p>
            <div className="ax2-cta-row">
              <a className="ax2-btn ax2-btn-primary" href="/brain">{t("Abrir Brain gratis", "Open Brain for free")}</a>
            </div>
          </div>
        </div>
      </section>

      <section className="ax2-section" id="robotica">
        <div className="ax2-shell">
          <div className="ax2-band ax2-reveal">
            <div className="ax2-split-copy">
              <span className="ax2-kicker">AxiomAI Robotics</span>
              <h2>{t("Cuando la operación física también necesita manos.", "When your physical operation needs a hand too.")}</h2>
              <p>{t("Robots de servicio, de limpieza y brazos colaborativos, escogidos según lo que tu negocio necesita.", "Service robots, cleaning robots and collaborative arms, chosen for what your business needs.")}</p>
              <p className="ax2-muted">{t("Trabajamos con", "We work with")} PUDU · Gaussium · Universal Robots · Vention</p>
              <div className="ax2-cta-row">
                <a className="ax2-btn ax2-btn-ghost" href="/robotics">{t("Calcula tu ahorro con robótica", "Estimate your robotics savings")} →</a>
              </div>
            </div>
            <div className="ax2-media">
              <LazyVideo src="/videos/axiomai-robotics-showcase-bg-light.mp4" />
            </div>
          </div>
        </div>
      </section>

      <section className="ax2-section ax2-alt" id="precios">
        <div className="ax2-shell ax2-narrow">
          <div className="ax2-head ax2-center ax2-reveal">
            <span className="ax2-kicker">{t("Precios", "Pricing")}</span>
            <h2>{t("Simple y sin costo de activación.", "Simple, with no activation fee.")}</h2>
            <p>{t("Cada plan incluye 2 usuarios por negocio. IVU aparte.", "Each plan includes 2 users per business. Sales tax not included.")}</p>
          </div>
          <div className="ax2-grid ax2-grid-2 ax2-reveal">
            <article className="ax2-card ax2-price">
              <h3>{t("Básico", "Basic")}</h3>
              <div className="ax2-amount"><strong>$9.99</strong><span>/{t("mes", "mo")}</span></div>
              <p className="ax2-amber">{t("Los primeros 3 meses, luego $17.95/mes. Oferta válida hasta el 14 de enero de 2027.", "First 3 months, then $17.95/mo. Offer valid through January 14, 2027.")}</p>
              <ul>
                <li>{t("Axira en WhatsApp y llamadas", "Axira on WhatsApp and calls")}</li>
                <li>{t("CRM con seguimiento", "CRM with follow-up")}</li>
                <li>{t("Activación gratis", "Free activation")}</li>
              </ul>
              <a className="ax2-btn ax2-btn-ghost" href="#evaluacion">{t("Empezar", "Get started")}</a>
            </article>
            <article className="ax2-card ax2-price ax2-price-pro">
              <span className="ax2-badge">{t("Para equipos de ventas", "For sales teams")}</span>
              <h3>Pro</h3>
              <div className="ax2-amount"><strong>$29.99</strong><span>/{t("mes", "mo")}</span></div>
              <p className="ax2-muted">{t("Para negocios que venden todos los días.", "For businesses that sell every day.")}</p>
              <ul>
                <li>{t("Todo lo del plan Básico", "Everything in Basic")}</li>
                <li>{t("Más minutos de llamadas", "More call minutes")}</li>
                <li>{t("Personalización para tu industria", "Customized for your industry")}</li>
              </ul>
              <a className="ax2-btn ax2-btn-primary" href="#evaluacion">{t("Agenda un demo", "Book a demo")}</a>
            </article>
          </div>
          <p className="ax2-center ax2-muted ax2-note">{t("¿Necesitas algo más grande? Creamos CRM y automatizaciones a la medida de tu operación.", "Need something bigger? We build custom CRMs and automations for your operation.")}</p>
        </div>
      </section>

      <section className="ax2-section">
        <div className="ax2-shell ax2-narrow">
          <div className="ax2-head ax2-center ax2-reveal">
            <span className="ax2-kicker">{t("Preguntas frecuentes", "FAQ")}</span>
            <h2>{t("Lo que más nos preguntan", "What people ask us most")}</h2>
          </div>
          <div className="ax2-faq ax2-reveal">
            {faqs.map((faq) => (
              <details key={faq.q}>
                <summary>{faq.q}</summary>
                <p>{faq.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="ax2-section ax2-tight" id="evaluacion">
        <div className="ax2-shell">
          <div className="ax2-contact ax2-reveal">
            <div className="ax2-contact-copy">
              <span className="ax2-kicker">{t("Comienza aquí", "Start here")}</span>
              <h2>{t("Cuéntanos qué está frenando tu operación.", "Tell us what's holding your operation back.")}</h2>
              <p>{t("No necesitas saber qué tecnología usar. Cuéntanos qué está pasando y te ayudamos a identificar por dónde empezar. Evaluación inicial gratis y sin compromiso.", "You don't need to know which technology to use. Tell us what's happening and we'll help you find where to start. Free initial assessment, no commitment.")}</p>
              <ul className="ax2-contact-lines">
                <li><Icon d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /><a href="tel:+17874503679">+1 (787) 450-3679</a></li>
                <li><Icon d="M21 12a8 8 0 0 1-11.8 7L4 20l1.1-4.9A8 8 0 1 1 21 12Z" /><a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">WhatsApp</a></li>
                <li><Icon d="M4 6h16v12H4zM4 7l8 6 8-6" /><a href="mailto:axiomaisolutionspr@gmail.com">axiomaisolutionspr@gmail.com</a></li>
              </ul>
              {cameFromBrain && (
                <div className="ax2-brain-return">
                  <strong>{t("Caso recibido desde AxiomOS Brain", "Case received from AxiomOS Brain")}</strong>
                  <p>{t("El formulario conserva el contexto de tu análisis para que no tengas que empezar desde cero.", "The form keeps the context from your analysis so you don't have to start from scratch.")}</p>
                </div>
              )}
            </div>

            <form
              action="https://formsubmit.co/axiomaisolutionspr@gmail.com"
              method="POST"
              onSubmit={handleEvaluationSubmit}
              className="ax2-form"
            >
              <input
                type="hidden"
                name="_subject"
                value={
                  cameFromBrain
                    ? t("Nuevo caso desde AxiomOS Brain - AxiomAI Solutions", "New case from AxiomOS Brain - AxiomAI Solutions")
                    : t("Nueva solicitud - AxiomAI Solutions", "New request - AxiomAI Solutions")
                }
              />
              <input type="hidden" name="_template" value="table" />
              <input type="hidden" name="_next" value="https://www.axiomaisolutions.org/gracias" />
              <input type="hidden" name="_url" value="https://www.axiomaisolutions.org/" />
              <input type="text" name="_honey" style={{ display: "none" }} tabIndex={-1} autoComplete="off" />

              {cameFromBrain && (
                <>
                  <input type="hidden" name="origen" value="AxiomOS Brain" />
                  <input type="hidden" name="consulta_brain" value={safeBrainQuery} />
                  <input type="hidden" name="tipo_de_negocio_brain" value={effectiveBusinessType} />
                  <input type="hidden" name="foco_brain" value={effectiveFocus} />
                  <input type="hidden" name="canales_mencionados_brain" value={brainChannels} />
                  <input type="hidden" name="prioridad_brain" value={effectivePriority} />
                  <input type="hidden" name="complejidad_brain" value={effectiveComplexity} />
                  <input type="hidden" name="lectura_principal_brain" value={safeBrainSummary} />
                  <input type="hidden" name="estado_del_perfil_brain" value={brainProfileStatus} />
                  <input type="hidden" name="interacciones_brain" value={String(effectiveInteractionCount)} />
                  <input type="hidden" name="contexto_del_cliente_brain" value={safeBrainUserContext} />
                  <input type="hidden" name="analisis_brain" value={safeBrainAnalysis} />
                  <input type="hidden" name="fecha_del_analisis_brain" value={brainCreatedAt} />
                </>
              )}

              <div className="ax2-form-grid">
                <label>
                  {t("Nombre", "Name")}
                  <input required name="nombre" type="text" autoComplete="name" placeholder={t("Tu nombre", "Your name")} />
                </label>
                <label>
                  {t("Nombre del negocio", "Business name")}
                  <input name="negocio" type="text" autoComplete="organization" placeholder={t("Tu empresa o negocio", "Your company or business")} />
                </label>
                <label>
                  {t("Teléfono / WhatsApp", "Phone / WhatsApp")}
                  <input required name="telefono" type="tel" autoComplete="tel" placeholder="(787) 000-0000" />
                </label>
                <label>
                  {t("Correo electrónico", "Email address")}
                  <input required name="email" type="email" autoComplete="email" placeholder={t("correo@ejemplo.com", "email@example.com")} />
                </label>
                <label className="ax2-span-2">
                  {t("¿Qué necesitas automatizar o mejorar?", "What do you need to automate or improve?")}
                  <textarea
                    required
                    name="mensaje"
                    rows={4}
                    value={evaluationMessage}
                    onChange={(event) => setEvaluationMessage(event.target.value)}
                    placeholder={t("Ej.: se nos quedan llamadas sin contestar después de las 5 p.m.", "E.g.: we miss calls after 5 p.m.")}
                  />
                </label>
              </div>

              <button className="ax2-btn ax2-btn-primary ax2-btn-block" type="submit" disabled={formSubmitting}>
                {formSubmitting
                  ? t("Enviando...", "Sending...")
                  : cameFromBrain
                    ? t("Enviar caso para evaluación", "Submit case for assessment")
                    : t("Quiero mi evaluación gratis", "Get my free assessment")}
              </button>

              {formError && (
                <div className="ax2-error" role="alert">
                  {t("No se pudo confirmar el envío:", "We could not confirm the submission:")} {formError}
                </div>
              )}
            </form>
          </div>
        </div>
      </section>

      <footer className="ax2-footer">
        <div className="ax2-shell ax2-footer-inner">
          <div>
            <strong>AxiomAI Solutions LLC</strong>
            <p>{t("Automatización, inteligencia artificial y software · Puerto Rico", "Automation, artificial intelligence and software · Puerto Rico")}</p>
          </div>
          <nav aria-label={t("Enlaces del pie de página", "Footer links")}>
            <a href="/brain">Brain</a>
            <a href="/robotics">{t("Robótica", "Robotics")}</a>
            <a href="/privacy">{t("Privacidad", "Privacy")}</a>
            <a href="/terms">{t("Términos", "Terms")}</a>
          </nav>
          <small>© 2026 AxiomAI Solutions</small>
        </div>
      </footer>
      <PoweredBy className="ax2-powered" />
    </main>
  );
}
