import type { Metadata } from "next";
import { RestablecerContent } from "./reset-form";

export const metadata: Metadata = { title: "Nueva contraseña" };

export default function RestablecerPage() {
  return <RestablecerContent />;
}
