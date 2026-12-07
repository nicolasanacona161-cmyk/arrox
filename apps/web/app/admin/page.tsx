"use client";

import { ArrowRight, ChartLine, Tag } from "lucide-react";
import Link from "next/link";
import { SUBSCRIPTION_STATUSES, formatCop } from "@arrox/shared";
import { AdminTitle } from "@/components/admin/admin-title";
import { StatCard } from "@/components/admin/stat-card";
import { ErrorState, LoadingBlock, SUB_LABEL, cx } from "@/components/ui";
import { api } from "@/lib/api";
import { daysBetween, fmtDate, fmtDateTime, todayIso } from "@/lib/format";
import { useApi } from "@/lib/use-api";

const BAR: Record<string, string> = {
  TRIALING: "bg-espiga-2",
  ACTIVE: "bg-arrozal",
  PAST_DUE: "bg-alerta",
  CANCELED: "bg-tinta-3",
  EXPIRED: "bg-sube",
};

export default function AdminResumen() {
  const q = useApi("admin-stats", api.admin.stats);
  const s = q.data;
  const totalSubs = s ? SUBSCRIPTION_STATUSES.reduce((a, k) => a + (s.subscriptions[k] ?? 0), 0) : 0;
  const priceAge = s?.lastPriceDate ? daysBetween(s.lastPriceDate, todayIso()) : null;

  return (
    <>
      <AdminTitle kicker="Administración" title="Resumen" />
      {q.loading && !s ? (
        <LoadingBlock rows={3} />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.reload} />
      ) : s ? (
        <div className="space-y-8">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              tone="verde"
              label="Ingreso mensual recurrente (MRR)"
              value={formatCop(s.mrrCop)}
              hint={`${s.subscriptions.ACTIVE ?? 0} suscripciones activas`}
            />
            <StatCard label="Ingresos últimos 30 días" value={formatCop(s.revenueLast30dCop)} hint="Pagos aprobados" />
            <StatCard
              label="Tenderos"
              value={s.users.tenderos}
              hint={`${s.users.newLast30d} nuevos en 30 días · ${s.users.total} usuarios en total`}
            />
            <StatCard
              tone={s.pendingForecasts > 0 ? "espiga" : "default"}
              label="Predicciones pendientes"
              value={s.pendingForecasts}
              hint="Borradores y aprobadas sin publicar"
            />
          </div>

          <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
            <section aria-labelledby="subs" className="tarjeta p-5 sm:p-6">
              <h2 id="subs" className="text-2xl">
                Suscriptores por estado
              </h2>
              <div className="mt-4 flex h-4 overflow-hidden rounded-full bg-papel-2" aria-hidden="true">
                {SUBSCRIPTION_STATUSES.map((k) =>
                  s.subscriptions[k] ? (
                    <div
                      key={k}
                      className={BAR[k]}
                      style={{ width: `${(s.subscriptions[k] / Math.max(1, totalSubs)) * 100}%` }}
                    />
                  ) : null,
                )}
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                {SUBSCRIPTION_STATUSES.map((k) => (
                  <div key={k} className="rounded-xl bg-papel/70 p-3">
                    <dt className="flex items-center gap-1.5 text-sm text-tinta-2">
                      <span aria-hidden="true" className={cx("size-2.5 rounded-full", BAR[k])} />
                      {SUB_LABEL[k]}
                    </dt>
                    <dd className="num font-display text-2xl">{s.subscriptions[k] ?? 0}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section aria-label="Estado de los datos" className="space-y-4">
              <div className={cx("tarjeta p-5", priceAge !== null && priceAge > 7 && "border-alerta/60 bg-alerta-50")}>
                <div className="flex items-center gap-2 text-tinta-2">
                  <Tag aria-hidden="true" className="size-5" /> Último precio cargado
                </div>
                <p className="mt-1 font-display text-2xl">{fmtDate(s.lastPriceDate)}</p>
                {priceAge !== null && priceAge > 7 && (
                  <p className="mt-1 text-sm font-bold text-alerta">
                    Hace {priceAge} días: conviene cargar precios nuevos.
                  </p>
                )}
                <Link href="/admin/precios" className="enlace mt-3 inline-flex min-h-11 items-center gap-1">
                  Cargar precios <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              </div>
              <div className="tarjeta p-5">
                <div className="flex items-center gap-2 text-tinta-2">
                  <ChartLine aria-hidden="true" className="size-5" /> Última predicción publicada
                </div>
                <p className="mt-1 font-display text-2xl">
                  {s.lastPublishedForecastAt ? fmtDateTime(s.lastPublishedForecastAt) : "Ninguna aún"}
                </p>
                <Link href="/admin/predicciones" className="enlace mt-3 inline-flex min-h-11 items-center gap-1">
                  Ir a predicciones <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              </div>
            </section>
          </div>
        </div>
      ) : null}
    </>
  );
}
