import { notFound } from "next/navigation";
import VocesPrueba from "./voces";

// Prueba de voces de catálogo (no clonadas) para personajes de videos. Solo QA/Preview; en producción no existe.
export default function Page() {
  if (process.env.VERCEL_ENV === "production") notFound();
  return <VocesPrueba />;
}
