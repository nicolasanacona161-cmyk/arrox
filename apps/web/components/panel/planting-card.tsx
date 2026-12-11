"use client";

import { Sprout } from "lucide-react";
import type { PlantingReportDTO } from "@arrox/shared";
import { cx } from "@/components/ui";
import { api } from "@/lib/api";
import { fmtDate, fmtThousands } from "@/lib/format";
import { useApi } from "@/lib/use-api";

/** "2026-I" → "primer semestre de 2026" */
export function periodText(period: string): string {
  const m = /^(\d{4})-(I{1,2})$/.exec(period);
  return m ? `${m[2] === "I" ? "primer" : "segundo"} semestre de ${m[1]}` : period;
}

/** Signo solo si el número redondeado no es cero: nunca "−0 %". */
const pct = (n: number, decimals = 1) => {
  const r = Math.abs(n).toFixed(decimals);
  const zero = Number(r) === 0;
  return `${zero ? "" : n > 0 ? "+" : "−"}${r.replace(".", ",")} %`;
};

function ChangeText({ r }: { r: PlantingReportDTO }) {
  if (r.changePct === null) return null;
  const c = r.changePct;
  return (
    <>
      ,{" "}
      <strong>
        {Math.abs(c).toFixed(1).replace(".", ",")} % {c < 0 ? "menos" : "más"}
      </strong>{" "}
      que un año antes
    </>
  );
}

/** Siembra en el país (ENAM del DANE) y qué hizo el precio otras veces que la siembra cambió así. */
export function PlantingCard() {
  const q = useApi("planting", api.planting);
  const d = q.data;
  if (!d?.latest) return null;
  const latest = d.latest;
  const c = latest.changePct ?? 0;
  const cases = d.similarCases;
  const ups = cases.filter((x) => x.priceChangePct >= 2).length;
  const downs = cases.filter((x) => x.priceChangePct <= -2).length;
  const worst = cases.length > 0 ? Math.min(...cases.map((x) => x.priceChangePct)) : 0;
  const maxAbs = Math.max(10, ...d.history.map((h) => Math.abs(h.changePct ?? 0)));

  return (
    <section aria-labelledby="siembra-titulo" className="tarjeta p-4 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="grid size-11 shrink-0 place-items-center rounded-full bg-papel-2 text-arrozal">
          <Sprout aria-hidden="true" className="size-6" />
        </div>
        <div className="min-w-0">
          <h2 id="siembra-titulo" className="text-2xl">
            Cuánto arroz se sembró en el país
          </h2>
          <p className="text-tinta-2">
            Lo que se siembra hoy es la cosecha de dentro de unos meses: menos siembra suele traer precios más altos.
          </p>
        </div>
      </div>

      <p className="mt-4 text-lg">
        En el {periodText(latest.period)} se sembraron <strong>{fmtThousands(latest.plantedHa)} hectáreas</strong>
        <ChangeText r={latest} />.
      </p>
      <p className="mt-1 text-sm text-tinta-2">
        Fuente: DANE y Fedearroz, Encuesta Nacional de Arroz Mecanizado, publicada el {fmtDate(latest.publishedAt)}.
      </p>

      {d.intention && (
        <p className="mt-3 rounded-xl bg-papel-2 p-3">
          Para el {periodText(d.intention.period)} se espera sembrar{" "}
          <strong>{fmtThousands(d.intention.plantedHa)} hectáreas</strong>
          <ChangeText r={d.intention} /> (intención de siembra según {d.intention.source}). El DANE todavía no lo ha
          medido.
        </p>
      )}

      {cases.length > 0 && d.product && (
        <div className="mt-5 border-t border-dashed border-linea pt-4">
          <h3 className="text-lg font-bold">Otras veces que la siembra {c < 0 ? "cayó" : "subió"} más de 10 %</h3>
          <p className="text-tinta-2">
            Así cambió el precio de {d.product.name.toLowerCase()} ({d.product.unitLabel.toLowerCase()}) en los 6 meses
            siguientes:
          </p>
          <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {cases.map((x) => (
              <li key={x.period} className="flex items-baseline justify-between gap-3 rounded-xl bg-papel-2 px-3 py-2">
                <span>
                  {periodText(x.period)}{" "}
                  <span className="text-sm text-tinta-2">
                    (siembra&nbsp;{pct(x.changePct, 0).replace(" ", "\u00a0")})
                  </span>
                </span>
                <strong
                  className={cx(
                    "shrink-0 whitespace-nowrap",
                    x.priceChangePct >= 2 ? "text-sube" : x.priceChangePct <= -2 && "text-baja",
                  )}
                >
                  {pct(x.priceChangePct, 0)}
                </strong>
              </li>
            ))}
          </ul>
          <p className="mt-2">
            {c < 0
              ? `Subió en ${ups} de ${cases.length} casos${
                  downs > 0
                    ? ` y bajó en ${downs}`
                    : worst > -0.5
                      ? " y en ningún caso bajó"
                      : ` y nunca bajó más de ${Math.round(-worst)} %`
                }.`
              : `Bajó en ${downs} de ${cases.length} casos${ups > 0 ? ` y subió en ${ups}` : ""}.`}{" "}
            {d.priceSinceLatestPct !== null &&
              `Desde que salió el dato del ${periodText(latest.period)}, el precio va ${pct(d.priceSinceLatestPct)}.`}
          </p>
        </div>
      )}

      {d.history.length > 1 && (
        <div className="mt-5 border-t border-dashed border-linea pt-4">
          <h3 className="text-lg font-bold">Siembra frente al año anterior</h3>
          <ul className="mt-3 flex h-28 items-stretch gap-1.5" aria-label="Cambio del área sembrada por semestre">
            {d.history.map((h) => {
              const v = h.changePct ?? 0;
              const size = `${(Math.abs(v) / maxAbs) * 50}%`;
              return (
                <li key={h.id} className="relative flex-1" aria-label={`${periodText(h.period)}: ${pct(v)}`}>
                  <span
                    className={cx(
                      "absolute inset-x-0 rounded-sm",
                      v < 0 ? "top-1/2 bg-alerta" : "bottom-1/2 bg-arrozal",
                    )}
                    style={{ height: size }}
                  />
                  <span className="absolute inset-x-0 top-1/2 border-t border-linea" />
                </li>
              );
            })}
          </ul>
          <div className="mt-1 flex gap-1.5 text-center text-[0.7rem] text-tinta-2" aria-hidden="true">
            {d.history.map((h) => (
              <span key={h.id} className="flex-1">
                {h.period.replace(/^20/, "")}
              </span>
            ))}
          </div>
        </div>
      )}

      <p className="mt-4 text-sm text-tinta-2">
        Es una señal de mediano plazo. La predicción de las próximas semanas solo la usa cuando, en nuestras pruebas con
        datos reales, la mejora.
      </p>
    </section>
  );
}
