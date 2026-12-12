"use client";

import { ArrowRight, Sparkles } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { DISCLAIMER } from "@arrox/shared";
import { AlertBanner } from "@/components/panel/alert-banner";
import { ForecastHero, Recommendation, mainItem } from "@/components/panel/forecast-hero";
import { MarginCalculator } from "@/components/panel/margin-calculator";
import { PageTitle, PanelError } from "@/components/panel/panel-header";
import { PlantingCard } from "@/components/panel/planting-card";
import { PriceCard } from "@/components/panel/price-card";
import { ProductPicker } from "@/components/panel/product-picker";
import { PriceChart } from "@/components/price-chart";
import { Disclaimer, EmptyState, Notice, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { addDaysIso, fmtDate, todayIso } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

export default function PanelInicio() {
  const { me } = useSession();
  const summary = useApi("summary", api.summary);
  const [selected, setSelected] = useState<string | null>(null);

  const data = summary.data;
  const forecast = data?.forecast ?? null;
  const principal = useMemo(() => mainItem(forecast), [forecast]);

  const withPrice = data?.prices.filter((p) => p.latest) ?? [];
  const productId = selected ?? principal?.product.id ?? withPrice[0]?.product.id ?? null;
  const current = data?.prices.find((p) => p.product.id === productId) ?? null;
  const fcItem = forecast?.items.find((i) => i.product.id === productId) ?? null;

  const from = addDaysIso(todayIso(), -180);
  const history = useApi(productId ? `hist:${productId}:${from}` : null, () => api.history(productId!, from));

  const bultoRef =
    current?.product.unit === "BULTO_50KG"
      ? current.latest?.priceCop
      : data?.prices.find((p) => p.product.unit === "BULTO_50KG" && p.product.category !== "PADDY")?.latest?.priceCop;

  const [w1 = "", w2 = ""] = me.user.name.trim().split(/\s+/);
  const firstName = /^(don|doña|dona|sr\.?|sra\.?|señor|señora)$/i.test(w1) && w2 ? `${w1} ${w2}` : w1;

  return (
    <>
      <Suspense fallback={null}>
        <Welcome />
      </Suspense>
      <PageTitle kicker={data?.asOf ? `Precios al ${fmtDate(data.asOf)}` : "Tu panel"} title={`Hola, ${firstName}`} />
      <AlertBanner />

      {summary.loading && !data ? (
        <div className="space-y-4" aria-busy="true">
          <span className="sr-only" role="status">
            Cargando precios y predicción…
          </span>
          <Skeleton className="h-72 rounded-[1.75rem]" />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-44" />
            ))}
          </div>
        </div>
      ) : summary.error ? (
        <PanelError error={summary.error} onRetry={summary.reload} />
      ) : data ? (
        <div className="space-y-8">
          {forecast ? (
            <div className="space-y-4">
              <ForecastHero forecast={forecast} item={principal} />
              {principal && <Recommendation item={fcItem ?? principal} />}
              <Link
                href={`/panel/predicciones/${forecast.id}`}
                className="enlace inline-flex min-h-11 items-center gap-1"
              >
                Ver la predicción completa de todos los productos <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </div>
          ) : (
            <EmptyState title="Aún no hay predicción publicada">
              Nuestro equipo está preparando la próxima. Te avisamos en la campanita apenas salga. Mientras tanto, aquí
              tienes el precio de hoy.
            </EmptyState>
          )}

          <section aria-labelledby="precios-titulo">
            <h2 id="precios-titulo" className="text-2xl sm:text-3xl">
              Último precio nacional
            </h2>
            <p className="mt-1 text-tinta-2">Toca un producto para verlo en la gráfica.</p>
            {data.prices.length === 0 ? (
              <div className="mt-4">
                <EmptyState title="Todavía no hay precios cargados">
                  Vuelve pronto: estamos cargando los primeros datos.
                </EmptyState>
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-3">
                {data.prices.map((p) => (
                  <PriceCard
                    key={p.product.id}
                    price={p}
                    selected={p.product.id === productId}
                    onSelect={() => setSelected(p.product.id)}
                  />
                ))}
              </div>
            )}
          </section>

          {productId && (
            <section aria-labelledby="grafica-titulo" className="tarjeta p-4 sm:p-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 id="grafica-titulo" className="text-2xl">
                    Cómo ha ido y hacia dónde va
                  </h2>
                  <p className="text-tinta-2">Últimos 6 meses{fcItem ? " y el pronóstico" : ""}.</p>
                </div>
                <div className="w-full sm:w-72">
                  <ProductPicker products={withPrice.map((p) => p.product)} value={productId} onChange={setSelected} />
                </div>
              </div>
              <div className="mt-4">
                {history.loading && !history.data ? (
                  <Skeleton className="h-[280px]" />
                ) : history.error ? (
                  <PanelError error={history.error} onRetry={history.reload} />
                ) : history.data && history.data.length > 0 ? (
                  <PriceChart
                    history={history.data}
                    forecast={fcItem?.series}
                    trend={fcItem?.trend}
                    label={`Historial de precio${fcItem ? " y pronóstico" : ""} de ${current?.product.name ?? "el producto"}`}
                  />
                ) : (
                  <p className="py-10 text-center text-tinta-2">Todavía no hay historial para este producto.</p>
                )}
              </div>
              {fcItem && fcItem.explanation.length > 0 && (
                <ul className="mt-4 space-y-1.5 border-t border-dashed border-linea pt-4 text-tinta-2">
                  {fcItem.explanation.slice(0, 3).map((e, i) => (
                    <li key={i} className="flex gap-2">
                      <Sparkles aria-hidden="true" className="mt-1 size-4 shrink-0 text-espiga" />
                      {e}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <PlantingCard />

          <MarginCalculator key={bultoRef ?? "x"} defaultBulto={bultoRef} />

          <Disclaimer className="rounded-2xl bg-papel-2 p-4" />
        </div>
      ) : null}
    </>
  );
}

function Welcome() {
  const params = useSearchParams();
  const { me } = useSession();
  if (params.get("bienvenida") !== "1") return null;
  const days = me.subscription?.daysLeft;
  return (
    <Notice tone="exito" title="¡Bienvenido a Arrox!" className="mb-6">
      Tu prueba gratis ya empezó{days ? `: tienes ${days} días para verlo todo` : ""}. {DISCLAIMER}
    </Notice>
  );
}
