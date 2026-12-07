"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

// Marks CRM pages (and the Meta review pages) so the floating BrainBot widget does not cover them.
export default function CrmPageFlag() {
  const pathname = usePathname();
  useEffect(() => {
    // También en las páginas que Meta revisa (conexión de la página y borrado de datos): sin el widget en español.
    const crm = ["/prospectos", "/conectar", "/data-deletion"].some(p => pathname?.startsWith(p)) ?? false;
    if (crm) document.body.dataset.crmPage = "1";
    else delete document.body.dataset.crmPage;
  }, [pathname]);
  return null;
}
