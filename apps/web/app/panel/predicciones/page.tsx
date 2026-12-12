"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { PageTitle, PanelError } from "@/components/panel/panel-header";
import { mainItem, movementPhrase } from "@/components/panel/forecast-hero";
import { ChangePill, Disclaimer, EmptyState, ForecastBadge, LoadingBlock } from "@/components/ui";
import { api } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { useApi } from "@/lib/use-api";

export default function PrediccionesPage() {
  const q = useApi("forecasts", api.forecasts);

  return (
    <>
      <PageTitle kicker="Predicciones" title="Todas las predicciones" />
      {q.loading && !q.data ? (
        <LoadingBlock rows={4} />
      ) : q.error ? (
        <PanelError error={q.error} onRetry={q.reload} />
      ) : !q.data?.length ? (
        <EmptyState title="Aún no hay predicción publicada">
          Cuando publiquemos la primera, aparecerá aquí y te avisaremos en la campanita.
        </EmptyState>
      ) : (
        <ol className="space-y-3">
          {q.data.map((f, idx) => {
            const item = mainItem(f);
            return (
              <li key={f.id}>
                <Link
                  href={`/panel/predicciones/${f.id}`}
                  className="tarjeta group flex items-center gap-4 p-4 transition-colors hover:bg-papel-2/60 sm:p-5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <ForecastBadge status={f.status} />
                      {idx === 0 && f.status === "PUBLISHED" && (
                        <span className="sello text-arrozal">La más reciente</span>
                      )}
                      <span className="text-sm text-tinta-2">{fmtDate(f.publishedAt ?? f.createdAt)}</span>
                    </div>
                    <p className="mt-2 font-display text-xl leading-snug sm:text-2xl">{f.headline}</p>
                    {item && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-tinta-2">
                        <ChangePill pct={item.changePct} size="sm" />
                        <span className="first-letter:uppercase">
                          {item.product.name}: {movementPhrase(item)}
                        </span>
                      </div>
                    )}
                  </div>
                  <ChevronRight
                    aria-hidden="true"
                    className="size-6 shrink-0 text-tinta-3 transition-transform group-hover:translate-x-1"
                  />
                </Link>
              </li>
            );
          })}
        </ol>
      )}
      <Disclaimer className="mt-8" />
    </>
  );
}
