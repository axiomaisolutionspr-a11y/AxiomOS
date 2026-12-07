"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

// Marks CRM pages (and the Security Command Center) so the floating BrainBot widget does not cover them.
export default function CrmPageFlag() {
  const pathname = usePathname();
  useEffect(() => {
    const crm = (pathname?.startsWith("/prospectos") || pathname?.startsWith("/seguridad")) ?? false;
    if (crm) document.body.dataset.crmPage = "1";
    else delete document.body.dataset.crmPage;
  }, [pathname]);
  return null;
}
