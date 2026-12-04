import type { Metadata } from "next";
import AvatarLab from "./AvatarLab";

export const metadata: Metadata = { title: "Laboratorio del avatar · AxiomAI", robots: { index: false, follow: false } };

export default function AvatarLabPage() {
  return <AvatarLab />;
}
