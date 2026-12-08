"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import AxiraLiveCRM from "./simple/AxiraLiveCRM";

const OPEN = "axira-live-open";
/** Abre a Axira en vivo desde cualquier botón del CRM. */
export const openAxiraLive = () => window.dispatchEvent(new Event(OPEN));

// Axira en vivo vive en el marco del CRM, no dentro de una pantalla: así el círculo flotante
// sigue hablando mientras se abre un cliente, la agenda o Messenger.
export default function AxiraFloat() {
  const path = usePathname() || "";
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(OPEN, on);
    return () => window.removeEventListener(OPEN, on);
  }, []);
  if (path.startsWith("/prospectos/acceso") || path.startsWith("/prospectos/autopilot")) return null;
  return <AxiraLiveCRM open={open} onClose={() => setOpen(false)} />;
}
