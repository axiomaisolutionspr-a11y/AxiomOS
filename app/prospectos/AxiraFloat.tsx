"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import AxiraLiveCRM from "./simple/AxiraLiveCRM";

const OPEN = "axira-live-open";
const KEEP = "axira-flotando";
/** Abre a Axira en vivo desde cualquier botón del CRM. */
export const openAxiraLive = () => window.dispatchEvent(new Event(OPEN));

// Axira en vivo vive en el marco del CRM, no dentro de una pantalla: así el círculo flotante
// sigue hablando mientras se abre un cliente, la agenda o Messenger.
export default function AxiraFloat() {
  const path = usePathname() || "";
  const [open, setOpen] = useState(false);
  const [restored, setRestored] = useState(false);
  // Si el CRM se cerró con el círculo en pantalla, vuelve a aparecer (en silencio) al abrirlo.
  useEffect(() => {
    const timer = setTimeout(() => { try { if (localStorage.getItem(KEEP) === "1") { setRestored(true); setOpen(true); } } catch { /* sin almacenamiento */ } }, 0);
    return () => clearTimeout(timer);
  }, []);
  const keep = (on: boolean) => { try { if (on) localStorage.setItem(KEEP, "1"); else localStorage.removeItem(KEEP); } catch { /* sin almacenamiento */ } };
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(OPEN, on);
    return () => window.removeEventListener(OPEN, on);
  }, []);
  if (path.startsWith("/prospectos/acceso") || path.startsWith("/prospectos/autopilot")) return null;
  return <AxiraLiveCRM key={restored ? "circulo" : "panel"} startFloating={restored} onFloating={keep} open={open} onClose={() => setOpen(false)} />;
}
