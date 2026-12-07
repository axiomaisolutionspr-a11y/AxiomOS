import type { Metadata } from "next";
import "./security.css";
import SecurityCommandCenter from "./SecurityCommandCenter";

export const metadata: Metadata = {
  title: "AxiomAI Security · Command Center (demo)",
  description: "Demostración del centro de mando de seguridad de AxiomAI: cámaras, control de acceso, robots, guardias y Axira. Datos ficticios.",
  robots: { index: false, follow: false },
};

export default function SeguridadPage() {
  return <SecurityCommandCenter />;
}
