import type { Metadata } from "next";
import { notFound } from "next/navigation";
import BrainButton from "../../brain-button";
import AppNav from "../../app-nav";
import ExperienceControls from "../../experience-controls";
import FuturoFx from "../../futuro-fx";
import HoloLogo from "../../holo-logo";
import { uiPrefs } from "../../prefs";
import DemoTour from "../demo-tour";
import { VENTAS_CATALOG, VENTAS_TEXT } from "../demo-ventas";

export const dynamic = "force-dynamic";

// Vista previa con la marca de AxiomAI cuando se comparte el enlace (WhatsApp, mensajes, redes).
export const metadata: Metadata = {
  metadataBase: new URL("https://autopilot-qa.axiomaisolutions.org"),
  title: "Axira para vendedores independientes · AxiomAI Solutions",
  description: "Demostración del CRM con Axira: conversaciones, agenda, inventario y seguimiento para vendedores de purificadores de agua y baterías solares.",
  icons: { icon: "/logo.png", apple: "/logo.png" },
  openGraph: {
    title: "Axira para vendedores independientes",
    description: "Demostración del CRM de AxiomAI Solutions con Axira, tu asistente de ventas.",
    siteName: "AxiomAI Solutions",
    images: [{ url: "/LOGO_HOME_FINAL.png", alt: "AxiomAI Solutions" }],
    type: "website",
    locale: "es_PR",
  },
  twitter: { card: "summary_large_image", title: "Axira para vendedores independientes", images: ["/LOGO_HOME_FINAL.png"] },
  robots: { index: false, follow: false },
};

// Recorrido para vendedores independientes (purificadores de agua, baterías solares y otros equipos).
// Solo datos de demostración; activo en vistas de prueba, en producción solo si se habilita.
export default async function VentasDemoPage() {
  const enabled = process.env.VERCEL_ENV === "preview" || process.env.AXIOMOS_DEMO_TOUR_ENABLED === "true";
  if (!enabled) notFound();
  const { lang, mode, theme, hue, themeStyle, t } = await uiPrefs();
  const v = VENTAS_TEXT[lang];

  return <main lang={lang} data-fx-mode={mode} data-fx-theme={theme} style={themeStyle} className="fx min-h-screen bg-slate-100 text-slate-950">
    <FuturoFx />
    <header className="fx-has-brain bg-slate-950 px-5 py-7 text-white">
      <BrainButton label={t.brainButton} />
      <div className="mx-auto flex max-w-6xl flex-wrap items-start justify-between gap-4">
        <HoloLogo label={t.backToCrm} href="/prospectos/autopilot" />
        <div className="min-w-0 flex-1 basis-64">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-300">AxiomOS Autopilot · {v.badge}</p>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{v.title}</h1>
        </div>
        <ExperienceControls lang={lang} mode={mode} theme={theme} hue={hue} />
      </div>
    </header>
    <div className="mx-auto grid max-w-6xl gap-5 px-4 py-6 sm:px-5">
      <AppNav t={t} current="demo" />
      <DemoTour lang={lang} catalog={VENTAS_CATALOG} profile="ventas" />
    </div>
  </main>;
}
