import type { Metadata } from "next";
import "../security.css";
import "./installations.css";
import ClientOnly from "./ClientOnly";

export const metadata: Metadata = {
  title: "AxiomAI Security · Cámaras y alarma (demo)",
  description: "Módulo de cámaras y alarma para compañías de seguridad. Demostración simulada con datos ficticios.",
  robots: { index: false, follow: false },
};

export default function InstalacionesPage() {
  return <ClientOnly />;
}
