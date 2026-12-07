import { cookies } from "next/headers";
import CRMWorkspace from "../simple/CRMWorkspace";
import { crmLook } from "../_fx/crm-look";
export default async function DemoCRMPage() {
  const jar = await cookies();
  // Hora fija del servidor para los ejemplos: el navegador hidrata con la misma.
  const demoNow = new Date().getTime();
  return <CRMWorkspace mode="demo" demoNow={demoNow} initialContacts={[]} look={crmLook((n) => jar.get(n)?.value)} />;
}
