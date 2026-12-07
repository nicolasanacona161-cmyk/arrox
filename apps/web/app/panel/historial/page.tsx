"use client";

import { useId, useState } from "react";
import { UNIT_LABEL, convertUnitPrice, formatCop, pctChange } from "@arrox/shared";
import { PageTitle, PanelError } from "@/components/panel/panel-header";
import { ProductPicker } from "@/components/panel/product-picker";
import { PriceChart } from "@/components/price-chart";
import { ChangePill, EmptyState, LoadingBlock, Skeleton, cx } from "@/components/ui";
import { api } from "@/lib/api";
import { addDaysIso, fmtDate, todayIso } from "@/lib/format";
import { useApi } from "@/lib/use-api";

const RANGOS = [
  { label: "1 mes", days: 30 },
  { label: "3 meses", days: 90 },
  { label: "6 meses", days: 180 },
  { label: "1 año", days: 365 },
];

export default function HistorialPage() {
  const products = useApi("products", api.products);
  const [productId, setProductId] = useState<string | null>(null);
  const [to, setTo] = useState(todayIso());
  const [from, setFrom] = useState(addDaysIso(todayIso(), -90));
  const fromId = useId();
  const toId = useId();

  const pid = productId ?? products.data?.[0]?.id ?? null;
  const product = products.data?.find((p) => p.id === pid);
  const validRange = from <= to;
  const hist = useApi(pid && validRange ? `hist:${pid}:${from}:${to}` : null, () => api.history(pid!, from, to));

  const rows = [...(hist.data ?? [])].reverse();
  const isBulto = product?.unit === "BULTO_50KG";

  return (
    <>
      <PageTitle kicker="Historial" title="Precios de semanas pasadas" />
      {products.loading && !products.data ? (
        <LoadingBlock rows={3} />
      ) : products.error ? (
        <PanelError error={products.error} onRetry={products.reload} />
      ) : !products.data?.length ? (
        <EmptyState title="Aún no hay productos">Pronto cargaremos los primeros precios.</EmptyState>
      ) : (
        <div className="space-y-6">
          <div className="tarjeta grid gap-4 p-4 sm:p-5 md:grid-cols-[1.3fr_1fr_1fr]">
            <ProductPicker products={products.data} value={pid} onChange={setProductId} />
            <div>
              <label htmlFor={fromId} className="etiqueta">
                Desde
              </label>
              <input
                id={fromId}
                type="date"
                className="campo"
                value={from}
                max={to}
                onChange={(e) => e.target.value && setFrom(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor={toId} className="etiqueta">
                Hasta
              </label>
              <input
                id={toId}
                type="date"
                className="campo"
                value={to}
                min={from}
                max={todayIso()}
                onChange={(e) => e.target.value && setTo(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-2 md:col-span-3" role="group" aria-label="Rangos rápidos">
              {RANGOS.map((r) => {
                const active = to === todayIso() && from === addDaysIso(todayIso(), -r.days);
                return (
                  <button
                    key={r.days}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setTo(todayIso());
                      setFrom(addDaysIso(todayIso(), -r.days));
                    }}
                    className={cx("btn btn-sm", active ? "btn-primario" : "btn-suave")}
                  >
                    {r.label}
                  </button>
                );
              })}
            </div>
          </div>

          {!validRange ? (
            <p className="text-sube">La fecha «desde» debe ser anterior a «hasta».</p>
          ) : hist.loading && !hist.data ? (
            <Skeleton className="h-80" />
          ) : hist.error ? (
            <PanelError error={hist.error} onRetry={hist.reload} />
          ) : !rows.length ? (
            <EmptyState title="Sin precios en estas fechas">Prueba con un rango más amplio.</EmptyState>
          ) : (
            <>
              <section className="tarjeta p-4 sm:p-6" aria-label="Gráfica del historial">
                <PriceChart history={hist.data ?? []} label={`Historial de ${product?.name ?? "producto"}`} />
              </section>
              <section className="tarjeta overflow-hidden" aria-labelledby="tabla-hist">
                <h2 id="tabla-hist" className="px-4 pt-4 text-xl sm:px-5">
                  {product?.name} · {product ? UNIT_LABEL[product.unit] : ""}
                </h2>
                <div className="mt-3 max-h-[32rem] overflow-auto">
                  <table className="tabla num">
                    <thead>
                      <tr>
                        <th scope="col">Fecha</th>
                        <th scope="col" className="text-right">
                          Precio
                        </th>
                        {isBulto && (
                          <th scope="col" className="hidden text-right sm:table-cell">
                            Libra
                          </th>
                        )}
                        <th scope="col" className="text-right">
                          Cambio
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r, i) => {
                        const prev = rows[i + 1];
                        return (
                          <tr key={r.date}>
                            <td>{fmtDate(r.date)}</td>
                            <td className="text-right font-bold">{formatCop(r.priceCop)}</td>
                            {isBulto && (
                              <td className="hidden text-right sm:table-cell">
                                {formatCop(convertUnitPrice(r.priceCop, "BULTO_50KG", "LIBRA"))}
                              </td>
                            )}
                            <td className="text-right">
                              {prev ? (
                                <ChangePill pct={pctChange(prev.priceCop, r.priceCop)} size="sm" />
                              ) : (
                                <span className="text-tinta-3">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>
      )}
    </>
  );
}
