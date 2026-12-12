import { notFound } from "next/navigation";
import AxiraCaraPrueba from "./prueba";

// Página de prueba de la cara en vivo (solo QA/Preview; en producción no existe).
export default function Page() {
  if (process.env.VERCEL_ENV === "production") notFound();
  return <AxiraCaraPrueba />;
}
