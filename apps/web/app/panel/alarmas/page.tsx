"use client";

import { BellRing, Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  ALERT_THRESHOLDS,
  DEFAULT_ALERT_THRESHOLD,
  UNIT_LABEL,
  formatCop,
  type PriceAlertDTO,
  type PriceAlertInput,
} from "@arrox/shared";
import { PageTitle } from "@/components/panel/panel-header";
import { EmptyState, ErrorState, LoadingBlock, Notice, Spinner, cx } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

export default function AlarmasPage() {
  const { me } = useSession();
  const q = useApi("alerts", api.alerts);
  const [saving, setSaving] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save(row: PriceAlertDTO, patch: Partial<PriceAlertInput>) {
    const input: PriceAlertInput = {
      active: row.alert?.active ?? false,
      thresholdPct: row.alert?.thresholdPct ?? DEFAULT_ALERT_THRESHOLD,
      onDrop: row.alert?.onDrop ?? false,
      ...patch,
    };
    const id = row.product.id;
    setSaving(id);
    setSavedId(null);
    setError(null);
    q.setData((prev) => (prev ?? []).map((r) => (r.product.id === id ? { ...r, alert: input } : r)));
    try {
      q.setData(await api.saveAlert(id, input));
      setSavedId(id);
    } catch (err) {
      setError(errorMessage(err));
      await q.reload();
    } finally {
      setSaving(null);
    }
  }

  const activeCount = q.data?.filter((r) => r.alert?.active).length ?? 0;
  const noAccess = me.user.role !== "ADMIN" && !me.subscription?.hasAccess;

  return (
    <>
      <PageTitle kicker="Avisos" title="Alarmas de precio" />
      <p className="mb-5 max-w-2xl text-tinta-2">
        Escoge qué productos vigilar y cuánto tiene que moverse el precio para avisarte. Te avisamos dos veces: antes,
        cuando la predicción dice que va a subir, y cuando cargamos el precio nuevo de la semana.
      </p>

      {noAccess && (
        <Notice tone="alerta" className="mb-4">
          Tus alarmas quedan guardadas, pero solo suenan mientras tengas el plan activo.{" "}
          <Link href="/panel/suscripcion" className="enlace">
            Activar plan
          </Link>
        </Notice>
      )}
      {error && (
        <Notice tone="error" className="mb-4">
          {error}
        </Notice>
      )}

      {q.loading && !q.data ? (
        <LoadingBlock rows={4} label="Cargando tus alarmas…" />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.reload} />
      ) : !q.data?.length ? (
        <EmptyState title="Aún no hay productos" icon={<BellRing className="size-7" />}>
          Cuando carguemos los primeros precios podrás poner tus alarmas.
        </EmptyState>
      ) : (
        <>
          <p className="mb-3 text-sm font-bold text-tinta-2" role="status">
            {activeCount === 0
              ? "No tienes alarmas encendidas."
              : activeCount === 1
                ? "Tienes 1 alarma encendida."
                : `Tienes ${activeCount} alarmas encendidas.`}
          </p>
          <ul className="space-y-3">
            {q.data.map((row) => (
              <AlertRow
                key={row.product.id}
                row={row}
                busy={saving === row.product.id}
                saved={savedId === row.product.id}
                onChange={(patch) => void save(row, patch)}
              />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function AlertRow({
  row,
  busy,
  saved,
  onChange,
}: {
  row: PriceAlertDTO;
  busy: boolean;
  saved: boolean;
  onChange: (patch: Partial<PriceAlertInput>) => void;
}) {
  const { product, alert, latestPrice } = row;
  const active = alert?.active ?? false;
  const threshold = alert?.thresholdPct ?? DEFAULT_ALERT_THRESHOLD;
  const switchId = `alarma-${product.id}`;

  return (
    <li className={cx("tarjeta p-4 sm:p-5", active && "border-arrozal/40 bg-crudo")}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <label htmlFor={switchId} className="block cursor-pointer text-lg font-bold leading-snug">
            {product.name}
          </label>
          <p className="text-sm text-tinta-2">
            {UNIT_LABEL[product.unit]}
            {latestPrice !== null && <> · hoy {formatCop(latestPrice)}</>}
          </p>
          {product.category === "PADDY" && (
            <p className="mt-1 text-sm text-tinta-2">
              El paddy suele subir antes que el arroz blanco: es la señal más temprana.
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {busy ? (
            <Spinner className="size-4" label="Guardando" />
          ) : (
            saved && <Check aria-label="Guardado" className="size-4 text-baja" />
          )}
          <button
            id={switchId}
            type="button"
            role="switch"
            aria-checked={active}
            onClick={() => onChange({ active: !active })}
            className={cx(
              "relative h-8 w-14 shrink-0 rounded-full transition-colors focus-visible:outline-offset-2",
              active ? "bg-arrozal" : "bg-papel-3",
            )}
          >
            <span className="sr-only">Avisarme sobre {product.name}</span>
            <span
              aria-hidden="true"
              className={cx(
                "absolute top-1 size-6 rounded-full bg-crudo shadow transition-[left]",
                active ? "left-7" : "left-1",
              )}
            />
          </button>
        </div>
      </div>

      {active && (
        <div className="mt-4 space-y-3 border-t border-linea pt-4">
          <fieldset>
            <legend className="text-sm font-bold">Avisarme si sube</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {ALERT_THRESHOLDS.map((t) => (
                <label
                  key={t}
                  className={cx(
                    "num flex min-h-11 min-w-16 cursor-pointer items-center justify-center rounded-full border-2 px-4 font-bold transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2",
                    threshold === t ? "border-arrozal bg-arrozal text-crudo" : "border-linea hover:border-arrozal/50",
                  )}
                >
                  <input
                    type="radio"
                    name={`umbral-${product.id}`}
                    value={t}
                    checked={threshold === t}
                    onChange={() => onChange({ thresholdPct: t })}
                    className="sr-only"
                  />
                  {t} % o más
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex cursor-pointer items-center gap-3 text-[0.95rem]">
            <input
              type="checkbox"
              checked={alert?.onDrop ?? false}
              onChange={(e) => onChange({ onDrop: e.target.checked })}
              className="size-5 accent-[#1d4a2c]"
            />
            También avisarme si baja {threshold} % o más (para aprovechar y comprar)
          </label>
        </div>
      )}
    </li>
  );
}
