"use client";

import { ArrowDownRight, ArrowRight, ArrowUpRight, Lock } from "lucide-react";
import Link from "next/link";
import { UNIT_LABEL, formatCop, type Trend } from "@arrox/shared";
import { api } from "@/lib/api";
import { fmtDayMonth } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { ChangePill, Skeleton, cx } from "./ui";

const TREND_COPY: Record<Trend, { title: string; tone: string; Icon: typeof ArrowUpRight }> = {
  UP: { title: "Se viene subida", tone: "bg-sube text-white", Icon: ArrowUpRight },
  DOWN: { title: "Viene bajando", tone: "bg-baja text-white", Icon: ArrowDownRight },
  STABLE: { title: "Se mantiene estable", tone: "bg-papel-3 text-tinta", Icon: ArrowRight },
};

/**
 * Muestra del panel en el landing: datos REALES de GET /public/teaser
 * (solo el producto de referencia y la dirección de la predicción) + una ilustración borrosa.
 */
export function TeaserCard({ cta = true }: { cta?: boolean }) {
  const q = useApi("teaser", api.teaser);
  const t = q.data;
  const ref = t?.reference ?? null;
  const trend = t?.forecastTrend ? TREND_COPY[t.forecastTrend] : null;

  return (
    <div className="relative mx-auto w-full max-w-[380px]">
      {/* Marco de celular */}
      <div className="rounded-[2.4rem] border-[6px] border-arrozal-900 bg-arrozal-900 p-1 shadow-[var(--shadow-hondo)]">
        <div className="overflow-hidden rounded-[1.9rem] bg-papel">
          <div className="flex items-center justify-between bg-arrozal px-4 py-3 text-crudo">
            <span className="font-display text-lg">Arrox</span>
            <span className="sello text-espiga-2">Muestra en vivo</span>
          </div>

          <div className="space-y-3 p-3.5">
            {/* Precio de referencia: dato real */}
            <section aria-label="Precio de referencia actual" className="tarjeta p-4">
              {q.loading ? (
                <div className="space-y-2">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-10 w-48" />
                  <Skeleton className="h-6 w-32" />
                </div>
              ) : q.error ? (
                <p className="text-tinta-2">
                  En este momento no pudimos traer el precio de hoy. Vuelve a intentarlo en un rato.
                </p>
              ) : !ref || !ref.latest ? (
                <p className="text-tinta-2">Muy pronto publicamos el primer precio de referencia.</p>
              ) : (
                <>
                  <p className="text-sm text-tinta-2">
                    {ref.product.name} · {UNIT_LABEL[ref.product.unit]}
                  </p>
                  <p className="num mt-1 font-display text-[2.6rem] leading-none text-tinta">
                    {formatCop(ref.latest.priceCop)}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <ChangePill pct={ref.change7dPct} label="7 días" size="sm" />
                    <ChangePill pct={ref.change30dPct} label="30 días" size="sm" />
                  </div>
                  <p className="mt-2 text-xs text-tinta-3">Precio al {fmtDayMonth(t?.asOf ?? ref.latest.date)}</p>
                </>
              )}
            </section>

            {/* Dirección de la predicción: dato real, sin cifras */}
            {!q.loading && !q.error && (
              <section aria-label="Dirección de la última predicción" className="tarjeta overflow-hidden">
                {trend ? (
                  <div className="flex items-center gap-3 p-4">
                    <span className={cx("grid size-12 shrink-0 place-items-center rounded-2xl", trend.tone)}>
                      <trend.Icon aria-hidden="true" className="size-7" strokeWidth={2.75} />
                    </span>
                    <div className="min-w-0">
                      <p className="sello text-tinta-3">Predicción</p>
                      <p className="font-display text-xl leading-tight">{trend.title}</p>
                      <p className="mt-0.5 flex items-center gap-1 text-sm text-tinta-2">
                        <Lock aria-hidden="true" className="size-3.5" />
                        Cuánto y cuándo: solo suscriptores
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="p-4 text-tinta-2">Aún no hay predicción publicada.</p>
                )}
              </section>
            )}

            {/* Ilustración borrosa: NO son datos reales */}
            <div className="relative" aria-hidden="true">
              <div className="tarjeta select-none p-4 blur-[5px]">
                <div className="flex items-end justify-between">
                  <span className="font-display text-3xl">+6,8 %</span>
                  <span className="text-sm">hacia el 24 de ene</span>
                </div>
                <svg viewBox="0 0 300 110" className="mt-3 w-full">
                  <path d="M0 80 L40 74 L80 78 L120 66 L160 62 L180 60 L300 22 L300 52 L180 60 Z" fill="#f7eac6" />
                  <path d="M0 80 L40 74 L80 78 L120 66 L160 62 L180 60" stroke="#1d4a2c" strokeWidth="3" fill="none" />
                  <path d="M180 60 L240 44 L300 36" stroke="#b3261e" strokeWidth="3" strokeDasharray="6 5" fill="none" />
                </svg>
                <div className="mt-2 grid grid-cols-3 gap-2 text-center text-sm">
                  <span className="rounded-lg bg-papel-2 p-2">$ 98.000</span>
                  <span className="rounded-lg bg-papel-2 p-2">$ 24.500</span>
                  <span className="rounded-lg bg-papel-2 p-2">$ 1.960</span>
                </div>
              </div>
              <div className="absolute inset-0 grid place-items-center">
                <span className="inline-flex items-center gap-2 rounded-full bg-arrozal px-4 py-2 text-sm font-bold text-crudo shadow-lg">
                  <Lock className="size-4" /> Gráfica y cifras del panel
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <p className="mt-3 text-center text-sm text-tinta-2">
        Arriba, datos reales de hoy. Abajo, una ilustración de lo que verás.
        {cta && (
          <>
            {" "}
            <Link href="/registro" className="enlace">
              Desbloquéalo gratis
            </Link>
          </>
        )}
      </p>
    </div>
  );
}
