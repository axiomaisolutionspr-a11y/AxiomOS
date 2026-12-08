import type { Metadata, Viewport } from "next";
import PoweredBy from "../components/PoweredBy";
import AxiraFloat from "./AxiraFloat";
import CrmInstall from "./CrmInstall";

export const metadata: Metadata = {
  title: "AxiomAI CRM",
  manifest: "/crm.webmanifest",
  applicationName: "AxiomAI CRM",
  appleWebApp: { capable: true, title: "AxiomAI CRM", statusBarStyle: "black-translucent" },
  icons: {
    icon: [
      { url: "/app-icons/icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/prospectos/icon", type: "image/webp", sizes: "any" },
    ],
    shortcut: "/app-icons/icon-192.png",
    apple: { url: "/app-icons/apple-touch-icon.png", sizes: "180x180" },
  },
};

export const viewport: Viewport = { themeColor: "#040a1a" };

export default function CRMLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <AxiraFloat />
      <CrmInstall />
      <PoweredBy />
    </>
  );
}
