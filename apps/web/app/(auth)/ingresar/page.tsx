import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Ingresar" };

export default function IngresarPage() {
  return (
    <>
      <h1 className="text-4xl">Hola de nuevo</h1>
      <p className="mt-2 text-tinta-2">Ingresa para ver el precio de hoy y la predicción.</p>
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </>
  );
}
