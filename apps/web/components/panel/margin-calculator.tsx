"use client";

import { Calculator } from "lucide-react";
import { useId, useState } from "react";
import { convertUnitPrice, formatCop } from "@arrox/shared";
import { fmtThousands, parseCop } from "@/lib/format";
import { cx } from "../ui";

function roundUp50(n: number) {
  return Math.ceil(n / 50) * 50;
}

export function MarginCalculator({ defaultBulto }: { defaultBulto?: number | null }) {
  const [bultoText, setBultoText] = useState(defaultBulto ? fmtThousands(defaultBulto) : "");
  const [margin, setMargin] = useState(20);
  const bulto = parseCop(bultoText);
  const costoLibra = bulto ? convertUnitPrice(bulto, "BULTO_50KG", "LIBRA") : null;
  const costoArroba = bulto ? convertUnitPrice(bulto, "BULTO_50KG", "ARROBA") : null;
  const ventaLibra = costoLibra ? roundUp50(costoLibra * (1 + margin / 100)) : null;
  const ventaArroba = costoArroba ? roundUp50(costoArroba * (1 + margin / 100)) : null;
  const gananciaBulto = ventaLibra && bulto ? ventaLibra * 100 - bulto : null;
  const bultoId = useId();
  const marginId = useId();

  return (
    <section aria-labelledby="calc-titulo" className="tarjeta p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-2xl bg-espiga-50 text-espiga-900">
          <Calculator aria-hidden="true" className="size-6" />
        </span>
        <h2 id="calc-titulo" className="text-2xl">
          ¿A cuánto vendo la libra?
        </h2>
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={bultoId} className="etiqueta">
            Compré el bulto de 50 kg a
          </label>
          <div className="relative">
            <span aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-tinta-2">
              $
            </span>
            <input
              id={bultoId}
              inputMode="numeric"
              autoComplete="off"
              className="campo num pl-8 text-xl font-bold"
              placeholder="0"
              value={bultoText}
              onChange={(e) => {
                const n = parseCop(e.target.value);
                setBultoText(n === null ? "" : fmtThousands(n));
              }}
            />
          </div>
        </div>
        <div>
          <label htmlFor={marginId} className="etiqueta">
            Quiero ganar <span className="num">{margin} %</span>
          </label>
          <input
            id={marginId}
            type="range"
            min={0}
            max={60}
            step={1}
            value={margin}
            onChange={(e) => setMargin(Number(e.target.value))}
            className="mt-3 h-11 w-full accent-[#1d4a2c]"
            aria-valuetext={`${margin} por ciento`}
          />
          <div className="flex flex-wrap gap-1.5">
            {[10, 15, 20, 25, 30].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMargin(m)}
                aria-pressed={margin === m}
                className={cx(
                  "num min-h-11 min-w-12 rounded-full border px-3 text-sm font-bold",
                  margin === m ? "border-arrozal bg-arrozal text-crudo" : "border-linea bg-crudo text-tinta-2",
                )}
              >
                {m} %
              </button>
            ))}
          </div>
        </div>
      </div>

      <div aria-live="polite" className="mt-5 rounded-2xl bg-papel-2 p-4">
        {ventaLibra ? (
          <>
            <p className="text-tinta-2">Vende la libra a</p>
            <p className="num font-display text-5xl text-arrozal">{formatCop(ventaLibra)}</p>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-tinta-2">Te cuesta la libra</dt>
                <dd className="num font-bold">{formatCop(costoLibra)}</dd>
              </div>
              <div>
                <dt className="text-tinta-2">Arroba a</dt>
                <dd className="num font-bold">{formatCop(ventaArroba)}</dd>
              </div>
              <div>
                <dt className="text-tinta-2">Ganas por bulto</dt>
                <dd className="num font-bold text-baja">{formatCop(gananciaBulto)}</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs text-tinta-3">
              Un bulto de 50 kg trae 100 libras. Ganancia calculada sobre lo que te costó, redondeada a $50.
            </p>
          </>
        ) : (
          <p className="text-tinta-2">Escribe cuánto te costó el bulto para ver a cuánto vender.</p>
        )}
      </div>
    </section>
  );
}
