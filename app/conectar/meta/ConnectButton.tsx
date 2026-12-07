"use client";

import { useState } from "react";

export default function ConnectButton({ label, busy, lang, secondary = false }: { label: string; busy: string; lang: "en" | "es"; secondary?: boolean }) {
  const [connecting, setConnecting] = useState(false);
  const back = lang === "es" ? "/conectar/meta?lang=es" : "/conectar/meta";
  const go = () => { setConnecting(true); window.location.href = `/api/meta/oauth?return_to=${encodeURIComponent(back)}`; };
  return (
    <button className={`meta-connect-button${secondary ? " is-secondary" : ""}`} type="button" onClick={go} disabled={connecting}>
      {connecting ? busy : label}
    </button>
  );
}
