"use client";

import { ChevronRight, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FORECAST_STATUSES, type ForecastStatus } from "@arrox/shared";
import { AdminTitle } from "@/components/admin/admin-title";
import { mainItem, movementPhrase } from "@/components/panel/forecast-hero";
import {
  ChangePill,
  EmptyState,
  ErrorState,
  FC_LABEL,
  ForecastBadge,
  LoadingBlock,
  Modal,
  Notice,
  Spinner,
  cx,
} from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { useApi } from "@/lib/use-api";

export default function AdminPredicciones() {
  const router = useRouter();
  const [status, setStatus] = useState<ForecastStatus | "">("");
  const q = useApi(`admin-forecasts:${status}`, () => api.admin.forecasts(status || undefined));
  const [open, setOpen] = useState(false);
  const [horizon, setHorizon] = useState(12);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generar() {
    setLoading(true);
    setError(null);
    try {
      const f = await api.admin.generateForecast({ horizonWeeks: horizon });
      router.push(`/admin/predicciones/${f.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  }

  return (
    <>
      <AdminTitle kicker="Modelo" title="Predicciones">
        <button type="button" className="btn btn-primario" onClick={() => setOpen(true)}>
          <Sparkles aria-hidden="true" className="size-5" /> Generar predicción
        </button>
      </AdminTitle>

      <div role="group" aria-label="Filtrar por estado" className="mb-5 flex flex-wrap gap-2">
        {(["", ...FORECAST_STATUSES] as const).map((s) => (
          <button
            key={s || "all"}
            type="button"
            aria-pressed={status === s}
            onClick={() => setStatus(s)}
            className={cx("btn btn-sm", status === s ? "btn-primario" : "btn-suave")}
          >
            {s ? FC_LABEL[s] : "Todas"}
          </button>
        ))}
      </div>

      {q.loading && !q.data ? (
        <LoadingBlock rows={3} />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.reload} />
      ) : !q.data?.length ? (
        <EmptyState title="No hay predicciones con este estado">
          Genera una nueva a partir de los precios cargados.
        </EmptyState>
      ) : (
        <div className="tarjeta overflow-x-auto">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Estado</th>
                <th scope="col">Titular</th>
                <th scope="col">Producto principal</th>
                <th scope="col">Horizonte</th>
                <th scope="col">Creada</th>
                <th scope="col">
                  <span className="sr-only">Abrir</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((f) => {
                const item = mainItem(f);
                return (
                  <tr key={f.id}>
                    <td>
                      <ForecastBadge status={f.status} />
                    </td>
                    <td className="max-w-md">
                      <Link href={`/admin/predicciones/${f.id}`} className="font-bold hover:underline">
                        {f.headline}
                      </Link>
                      <p className="text-sm text-tinta-2">{f.items.length} productos</p>
                    </td>
                    <td>
                      {item ? (
                        <div className="flex flex-col gap-1">
                          <ChangePill pct={item.changePct} size="sm" />
                          <span className="text-sm text-tinta-2">
                            {item.product.name}: {movementPhrase(item)}
                          </span>
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="num">{f.horizonWeeks} sem.</td>
                    <td className="text-sm">
                      {fmtDateTime(f.createdAt)}
                      {f.createdBy && <span className="block text-tinta-2">{f.createdBy.name}</span>}
                    </td>
                    <td>
                      <Link
                        href={`/admin/predicciones/${f.id}`}
                        className="btn btn-suave btn-sm"
                        aria-label={`Revisar: ${f.headline}`}
                      >
                        Revisar <ChevronRight aria-hidden="true" className="size-4" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={open} onClose={() => !loading && setOpen(false)} title="Generar predicción">
        <p className="text-tinta-2">
          El modelo usa el historial de precios (y el paddy como indicador adelantado) para crear un{" "}
          <strong>borrador</strong>. Nada se publica hasta que lo revises, lo apruebes y lo publiques.
        </p>
        <label htmlFor="horizon" className="etiqueta mt-5">
          Horizonte: <span className="num">{horizon}</span> semanas
        </label>
        <input
          id="horizon"
          type="range"
          min={2}
          max={26}
          value={horizon}
          onChange={(e) => setHorizon(Number(e.target.value))}
          className="h-11 w-full accent-[#1d4a2c]"
        />
        <div className="flex justify-between text-sm text-tinta-2">
          <span>2 semanas</span>
          <span>26 semanas</span>
        </div>
        {error && (
          <Notice tone="error" className="mt-4">
            {error}
          </Notice>
        )}
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-suave" disabled={loading} onClick={() => setOpen(false)}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primario" disabled={loading} onClick={generar}>
            {loading ? <Spinner /> : <Sparkles aria-hidden="true" className="size-5" />}
            {loading ? "Generando…" : "Generar borrador"}
          </button>
        </div>
      </Modal>
    </>
  );
}
