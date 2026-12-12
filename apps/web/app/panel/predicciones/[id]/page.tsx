"use client";

import { ArrowLeft, Sparkles } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { CATEGORY_LABEL, UNIT_LABEL, formatCop, type ForecastItemDTO } from "@arrox/shared";
import { ConfidenceMeter } from "@/components/panel/confidence-meter";
import { ForecastHero, mainItem, movementPhrase } from "@/components/panel/forecast-hero";
import { PanelError } from "@/components/panel/panel-header";
import { PriceChart } from "@/components/price-chart";
import { ChangePill, Disclaimer, ForecastBadge, LoadingBlock, Skeleton, cx } from "@/components/ui";
import { api } from "@/lib/api";
import { addDaysIso, fmtDayMonth } from "@/lib/format";
import { useApi } from "@/lib/use-api";

export default function PrediccionDetalle() {
  const { id } = useParams<{ id: string }>();
  const q = useApi(`forecast:${id}`, () => api.forecast(id));

  return (
    <>
      <Link href="/panel/predicciones" className="enlace mb-4 inline-flex min-h-11 items-center gap-1.5">
        <ArrowLeft aria-hidden="true" className="size-4" /> Todas las predicciones
      </Link>
      {q.loading && !q.data ? (
        <LoadingBlock rows={4} />
      ) : q.error ? (
        <PanelError error={q.error} onRetry={q.reload} />
      ) : q.data ? (
        <div className="space-y-6">
          <div className="flex items-center gap-2">
            <ForecastBadge status={q.data.status} />
            {q.data.status === "ARCHIVED" && (
              <span className="text-sm text-tinta-2">Esta predicción fue reemplazada por una más reciente.</span>
            )}
          </div>
          <ForecastHero forecast={q.data} item={mainItem(q.data)} />
          <h2 className="pt-2 text-2xl sm:text-3xl">Producto por producto</h2>
          <div className="space-y-4">
            {q.data.items.map((item) => (
              <ItemCard key={item.id} item={item} createdAt={q.data!.createdAt} />
            ))}
          </div>
          <Disclaimer className="rounded-2xl bg-papel-2 p-4" />
        </div>
      ) : null}
    </>
  );
}

function ItemCard({ item, createdAt }: { item: ForecastItemDTO; createdAt: string }) {
  const [open, setOpen] = useState(false);
  const from = addDaysIso(createdAt.slice(0, 10), -120);
  const hist = useApi(open ? `h:${item.product.id}:${from}` : null, () => api.history(item.product.id, from));
  const up = item.trend === "UP";
  const down = item.trend === "DOWN";

  return (
    <article
      className={cx(
        "tarjeta overflow-hidden border-l-[6px]",
        up ? "border-l-sube" : down ? "border-l-baja" : "border-l-espiga",
      )}
    >
      <div className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-sans text-lg font-bold">{item.product.name}</h3>
            <p className="text-sm text-tinta-2">
              {item.product.brand ? `${item.product.brand} · ` : ""}
              {item.product.category === "PADDY" ? CATEGORY_LABEL.PADDY : UNIT_LABEL[item.product.unit]}
            </p>
          </div>
          <ChangePill pct={item.changePct} />
        </div>
        <p className="mt-2 text-lg font-bold first-letter:uppercase">{movementPhrase(item)}</p>
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-tinta-2">Hoy</dt>
            <dd className="num text-base font-bold">{formatCop(item.currentPrice)}</dd>
          </div>
          <div>
            <dt className="text-tinta-2">Esperado</dt>
            <dd className={cx("num text-base font-bold", up ? "text-sube" : down ? "text-baja" : "")}>
              {formatCop(item.predictedPrice)}
            </dd>
          </div>
          <div>
            <dt className="text-tinta-2">Rango probable</dt>
            <dd className="num font-bold">
              {formatCop(item.lowerBound)} – {formatCop(item.upperBound)}
            </dd>
          </div>
          <div>
            <dt className="text-tinta-2">Punto más alto</dt>
            <dd className="num font-bold">
              {formatCop(item.peakPrice)}
              {item.peakDate ? ` · ${fmtDayMonth(item.peakDate)}` : ""}
            </dd>
          </div>
        </dl>
        <div className="mt-4 max-w-sm">
          <ConfidenceMeter value={item.confidence} />
        </div>
        {(item.explanation.length > 0 || item.adminNote) && (
          <ul className="mt-4 space-y-1.5 text-tinta-2">
            {item.adminNote && (
              <li className="rounded-xl bg-espiga-50 p-3 text-tinta">
                <strong>Nota del equipo:</strong> {item.adminNote}
              </li>
            )}
            {item.explanation.map((e, i) => (
              <li key={i} className="flex gap-2">
                <Sparkles aria-hidden="true" className="mt-1 size-4 shrink-0 text-espiga" />
                {e}
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          className="btn btn-suave btn-sm mt-4"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? "Ocultar gráfica" : "Ver gráfica"}
        </button>
      </div>
      {open && (
        <div className="border-t border-linea bg-papel/60 p-4">
          {hist.loading && !hist.data ? (
            <Skeleton className="h-[260px]" />
          ) : hist.error ? (
            <PanelError error={hist.error} onRetry={hist.reload} />
          ) : (
            <PriceChart
              history={hist.data ?? []}
              forecast={item.series}
              trend={item.trend}
              height={260}
              label={`Historial y pronóstico de ${item.product.name}`}
            />
          )}
        </div>
      )}
    </article>
  );
}
