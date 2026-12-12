import type { Metadata } from "next";
import { PLAN } from "@arrox/shared";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Crear cuenta" };

export default function RegistroPage() {
  return (
    <>
      <p className="sello inline-block rounded-full bg-espiga-50 px-3 py-2 text-espiga-900">
        {PLAN.trialDays} días gratis · sin tarjeta
      </p>
      <h1 className="mt-4 text-4xl">Crea tu cuenta</h1>
      <p className="mt-2 text-tinta-2">Tarda un minuto. Empiezas a ver precios y predicciones de una vez.</p>
      <RegisterForm />
    </>
  );
}
