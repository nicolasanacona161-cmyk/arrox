"use client";

import { CreditCard, Lock, Smartphone } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PLAN, formatCop, type SubscriptionDTO } from "@arrox/shared";
import { errorMessage, startCheckout } from "@/lib/api";
import { TeaserCard } from "./teaser-card";
import { Notice, Spinner } from "./ui";

function motivo(sub: SubscriptionDTO | null | undefined): { titulo: string; texto: string } {
  switch (sub?.status) {
    case "EXPIRED":
      return sub.trialEndsAt && !sub.currentPeriodEnd
        ? { titulo: "Tu prueba gratis terminó", texto: "Para seguir viendo el precio de hoy y la predicción, activa tu plan." }
        : { titulo: "Tu suscripción venció", texto: "Renueva para volver a ver precios y predicciones." };
    case "CANCELED":
      return { titulo: "Tu suscripción está cancelada", texto: "Puedes volver cuando quieras: activa tu plan otra vez." };
    case "PAST_DUE":
      return { titulo: "Tienes un pago pendiente", texto: "Paga el mes para seguir viendo la información." };
    default:
      return { titulo: "Activa tu plan", texto: "Necesitas una suscripción para ver precios y predicciones." };
  }
}

/** Muro de pago: teaser real + bloque claro para pagar. */
export function Paywall({ subscription }: { subscription?: SubscriptionDTO | null }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const m = motivo(subscription);

  async function pagarMes() {
    setLoading(true);
    setError(null);
    try {
      await startCheckout();
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  }

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[1.1fr_1fr]">
      <section aria-labelledby="muro-titulo" className="tarjeta costura relative p-6 sm:p-8">
        <span className="grid size-14 place-items-center rounded-2xl bg-espiga-2 text-tinta">
          <Lock aria-hidden="true" className="size-7" />
        </span>
        <h2 id="muro-titulo" className="mt-4 text-3xl sm:text-4xl">
          {m.titulo}
        </h2>
        <p className="mt-2 text-lg text-tinta-2">{m.texto}</p>
        <p className="mt-5">
          <span className="num font-display text-5xl">{formatCop(subscription?.priceCop ?? PLAN.priceCop)}</span>
          <span className="text-tinta-2"> / mes</span>
        </p>

        {error && (
          <Notice tone="error" className="mt-4">
            {error}
          </Notice>
        )}

        <div className="mt-6 flex flex-col gap-3">
          <button type="button" onClick={pagarMes} disabled={loading} className="btn btn-primario min-h-14 text-lg">
            {loading ? <Spinner /> : <Smartphone aria-hidden="true" className="size-5" />}
            Pagar un mes con PSE o Nequi
          </button>
          <Link href="/panel/suscripcion#tarjeta" className="btn btn-borde min-h-14 text-lg">
            <CreditCard aria-hidden="true" className="size-5" />
            Activar pago automático con tarjeta
          </Link>
        </div>
        <p className="mt-4 text-sm text-tinta-2">Pagos seguros con Wompi. Puedes cancelar cuando quieras.</p>
      </section>

      <div>
        <p className="sello mb-3 text-center text-tinta-2">Así va el arroz hoy</p>
        <TeaserCard cta={false} />
      </div>
    </div>
  );
}
