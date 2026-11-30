import { cookies } from "next/headers";
import CRMWorkspace from "../simple/CRMWorkspace";
import { crmLook } from "../_fx/crm-look";
export default async function DemoCRMPage() {
  const jar = await cookies();
  return <CRMWorkspace mode="demo" initialContacts={[]} look={crmLook((n) => jar.get(n)?.value)} />;
}
