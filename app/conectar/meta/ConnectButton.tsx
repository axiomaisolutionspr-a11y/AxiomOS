"use client";

import { useState } from "react";

// Botón que abre el inicio de sesión de Meta (Facebook o Instagram) y vuelve a la misma página.
export default function ConnectButton({ label, busy, lang, secondary = false, start = "/api/meta/oauth", back = "/conectar/meta" }: {
  label: string; busy: string; lang: "en" | "es"; secondary?: boolean; start?: string; back?: string;
}) {
  const [connecting, setConnecting] = useState(false);
  const returnTo = lang === "es" ? `${back}?lang=es` : back;
  const go = () => { setConnecting(true); window.location.href = `${start}?return_to=${encodeURIComponent(returnTo)}`; };
  return (
    <button className={`meta-connect-button${secondary ? " is-secondary" : ""}`} type="button" onClick={go} disabled={connecting}>
      {connecting ? busy : label}
    </button>
  );
}
