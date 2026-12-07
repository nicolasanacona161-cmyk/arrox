"use client";

import { ArrowDownRight, ArrowRight, ArrowUpRight, Calculator, CalendarDays, Clock, ShoppingBasket } from "lucide-react";
import { useId, useState } from "react";
import {
  CATEGORY_LABEL,
  UNIT_LABEL,
  convertUnitPrice,
  formatCop,
  formatPct,
  type CurrentPriceDTO,
  type ForecastDTO,
  type ForecastItemDTO,
  type ProductDTO,
  type Trend,
} from "@arrox/shared";
import { fmtDate, fmtDayMonth, fmtThousands, parseCop } from "@/lib/format";
import { useSession } from "@/lib/session";
import { Paywall } from "./paywall";
import { ChangePill, ErrorState, cx } from "./ui";

/* ------------------------------------------------------------------ */

/** Error de una vista del panel: si es 402 muestra el muro de pago. */
export function PanelError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { me } = useSession();
  return <ErrorState error={error} onRetry={onRetry} paywall={<Paywall subscription={me.subscription} />} />;
}

export function PageTitle({ title, kicker, children }: { title: string; kicker?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        {kicker && <p className="sello text-espiga-900">{kicker}</p>}
        <h1 className="mt-1 text-[2rem] leading-tight sm:text-4xl">{title}</h1>
      </div>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Confianza                                                            */
/* ------------------------------------------------------------------ */

export function confidenceLabel(c: number): { text: string; tone: string } {
  if (c >= 0.7) return { text: "Alta", tone: "text-baja" };
  if (c >= 0.45) return { text: "Media", tone: "text-alerta" };
  return { text: "Baja", tone: "text-sube" };
}

export function ConfidenceMeter({ value, inverted }: { value: number; inverted?: boolean }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  const l = confidenceLabel(value);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className={inverted ? "text-crudo/80" : "text-tinta-2"}>Confianza</span>
        <span className={cx("num font-bold", inverted ? "text-crudo" : l.tone)}>
          {l.text} · {pct} %
        </span>
      </div>
      <div
        role="meter"
        aria-label="Confianza de la predicción"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={`${l.text}, ${pct} %`}
        className={cx("mt-1.5 h-2.5 overflow-hidden rounded-full", inverted ? "bg-crudo/20" : "bg-papel-3")}
      >
        <div className={cx("h-full rounded-full", inverted ? "bg-espiga-2" : "bg-arrozal")} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Elegir el ítem principal de una predicción                           */
/* ------------------------------------------------------------------ */

export function mainItem(forecast: ForecastDTO | null | undefined): ForecastItemDTO | null {
  if (!forecast?.items.length) return null;
  const sorted = [...forecast.items].sort((a, b) => a.product.sortOrder - b.product.sortOrder);
  return (
    sorted.find((i) => i.product.isReference) ??
    sorted.find((i) => i.product.category === "CORRIENTE" && i.product.unit === "BULTO_50KG") ??
    sorted.find((i) => i.product.category !== "PADDY") ??
    sorted[0] ??
    null
  );
}

const TREND_UI: Record<Trend, { verbo: string; Icon: typeof ArrowUpRight; bg: string; chip: string }> = {
  UP: { verbo: "sube", Icon: ArrowUpRight, bg: "bg-sube", chip: "bg-sube text-white" },
  DOWN: { verbo: "baja", Icon: ArrowDownRight, bg: "bg-baja", chip: "bg-baja text-white" },
  STABLE: { verbo: "se mantiene", Icon: ArrowRight, bg: "bg-alerta", chip: "bg-espiga-2 text-tinta" },
};

/**
 * "empieza a subir hacia el 4 de enero y llegaría a 5,4 % más al 1 de marzo"
 * expectedDate = cuándo cruza el umbral; el % total es al final del horizonte.
 */
export function movementPhrase(item: ForecastItemDTO): string {
  if (item.trend === "STABLE") return "se mantiene estable";
  const pct = formatPct(Math.abs(item.changePct)).replace("+", "");
  const sube = item.trend === "UP";
  const end = item.series.at(-1)?.date;
  const total = `${pct} ${sube ? "más" : "menos"}${end ? ` al ${fmtDayMonth(end)}` : ""}`;
  if (item.expectedDate) {
    return `empieza a ${sube ? "subir" : "bajar"} hacia el ${fmtDayMonth(item.expectedDate)} y llegaría a ${total}`;
  }
  return `${TREND_UI[item.trend].verbo} ${total}`;
}

/* ------------------------------------------------------------------ */
/* Tarjeta grande de la predicción publicada                            */
/* ------------------------------------------------------------------ */

export function ForecastHero({ forecast, item }: { forecast: ForecastDTO; item: ForecastItemDTO | null }) {
  const t = item ? TREND_UI[item.trend] : TREND_UI.STABLE;
  return (
    <section
      aria-labelledby="pred-titulo"
      className="relative overflow-hidden rounded-[1.75rem] bg-arrozal p-5 text-crudo shadow-[var(--shadow-hondo)] sm:p-7"
    >
      <svg aria-hidden="true" viewBox="0 0 200 200" className="absolute -right-10 -top-10 size-56 text-arrozal-2 opacity-70">
        {Array.from({ length: 7 }).map((_, i) => (
          <ellipse key={i} cx={100} cy={40} rx={10} ry={26} fill="currentColor" transform={`rotate(${i * 26 - 78} 100 120)`} />
        ))}
      </svg>
      <div className="relative">
        <div className="flex flex-wrap items-center gap-2">
          <span className="sello rounded-full bg-espiga-2 px-3 py-1.5 text-tinta">Predicción publicada</span>
          {forecast.publishedAt && (
            <span className="inline-flex items-center gap-1 text-sm text-crudo/80">
              <Clock aria-hidden="true" className="size-4" /> {fmtDate(forecast.publishedAt)}
            </span>
          )}
        </div>
        <h2 id="pred-titulo" className="mt-4 max-w-2xl text-[1.75rem] leading-tight sm:text-4xl">
          {forecast.headline}
        </h2>

        {item && (
          <div className="mt-5 grid gap-5 sm:grid-cols-[auto_1fr] sm:items-center">
            <div className="flex items-center gap-4">
              <span className={cx("grid size-20 shrink-0 place-items-center rounded-3xl shadow-lg", t.chip)}>
                <t.Icon aria-hidden="true" className="size-12" strokeWidth={2.75} />
              </span>
              <div>
                <p className="text-sm text-crudo/80">{item.product.name}</p>
                <p className="num font-display text-[2.6rem] leading-none sm:text-5xl">
                  {item.trend === "STABLE" ? "Estable" : formatPct(item.changePct)}
                </p>
                <p className="mt-1 text-lg font-bold first-letter:uppercase">{movementPhrase(item)}</p>
              </div>
            </div>
            <div className="grid gap-3 rounded-2xl bg-arrozal-900/45 p-4 sm:ml-auto sm:min-w-64">
              <div className="flex justify-between gap-3">
                <span className="text-crudo/80">Hoy</span>
                <span className="num font-bold">{formatCop(item.currentPrice)}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-crudo/80">Esperado</span>
                <span className="num font-bold text-espiga-2">{formatCop(item.predictedPrice)}</span>
              </div>
              <ConfidenceMeter value={item.confidence} inverted />
            </div>
          </div>
        )}
        {forecast.summary && <p className="mt-5 max-w-3xl whitespace-pre-line text-crudo/90">{forecast.summary}</p>}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Recomendación simple                                                 */
/* ------------------------------------------------------------------ */

export function Recommendation({ item }: { item: ForecastItemDTO }) {
  const lowConfidence = item.confidence < 0.45;
  const r =
    item.trend === "UP"
      ? {
          title: "Conviene comprar ahora",
          text: `Se espera que el ${item.product.name.toLowerCase()} ${movementPhrase(item)}. Si tienes dónde guardarlo, adelanta la compra.`,
          tone: "border-sube/40 bg-sube-50",
          icon: "bg-sube text-white",
          Icon: ShoppingBasket,
        }
      : item.trend === "DOWN"
        ? {
            title: "Puedes esperar",
            text: `Se espera que el precio ${movementPhrase(item)}. Compra solo lo de la semana y espera mejor precio.`,
            tone: "border-baja/40 bg-baja-50",
            icon: "bg-baja text-white",
            Icon: Clock,
          }
        : {
            title: "Compra lo normal",
            text: "No se esperan cambios grandes en las próximas semanas. Sigue con tu compra de siempre.",
            tone: "border-espiga/50 bg-espiga-50",
            icon: "bg-espiga-2 text-tinta",
            Icon: CalendarDays,
          };
  return (
    <section aria-label="Recomendación" className={cx("flex gap-4 rounded-3xl border-2 p-5", r.tone)}>
      <span className={cx("grid size-12 shrink-0 place-items-center rounded-2xl", r.icon)}>
        <r.Icon aria-hidden="true" className="size-6" />
      </span>
      <div>
        <p className="sello text-tinta-2">Nuestra recomendación</p>
        <p className="mt-1 font-display text-2xl leading-tight">{r.title}</p>
        <p className="mt-1.5 text-tinta-2">{r.text}</p>
        {lowConfidence && (
          <p className="mt-2 text-sm font-bold text-alerta">La confianza de esta predicción es baja: tómala con cautela.</p>
        )}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Tarjeta de precio actual                                             */
/* ------------------------------------------------------------------ */

export function PriceCard({
  price,
  selected,
  onSelect,
}: {
  price: CurrentPriceDTO;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const p = price.product;
  const isPaddy = p.category === "PADDY";
  const eq: Array<[string, number | null]> = isPaddy
    ? [["Por kilo", price.perKg]]
    : [
        ["Arroba", p.unit === "ARROBA" ? null : price.perArroba],
        ["Libra", p.unit === "LIBRA" ? null : price.perLibra],
      ];
  return (
    <article
      className={cx(
        "tarjeta flex flex-col p-4 transition-shadow",
        selected && "ring-[3px] ring-arrozal ring-offset-2 ring-offset-papel",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate font-sans text-[1.05rem] font-bold">{p.name}</h3>
          <p className="text-sm text-tinta-2">
            {p.brand ? `${p.brand} · ` : ""}
            {isPaddy ? CATEGORY_LABEL.PADDY : UNIT_LABEL[p.unit]}
          </p>
        </div>
      </div>
      {price.latest ? (
        <>
          <p className="num mt-2 font-display text-[2.1rem] leading-none">{formatCop(price.latest.priceCop)}</p>
          <p className="mt-1 text-xs text-tinta-3">
            {isPaddy ? UNIT_LABEL[p.unit] + " · " : ""}al {fmtDayMonth(price.latest.date)}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <ChangePill pct={price.change7dPct} label="7 d" size="sm" />
            <ChangePill pct={price.change30dPct} label="30 d" size="sm" />
          </div>
          {eq.some(([, v]) => v !== null) && (
            <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-dashed border-linea pt-3 text-sm">
              {eq
                .filter(([, v]) => v !== null)
                .map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-tinta-2">{k}</dt>
                    <dd className="num font-bold">{formatCop(v)}</dd>
                  </div>
                ))}
            </dl>
          )}
        </>
      ) : (
        <p className="mt-3 text-tinta-2">Aún sin precio cargado.</p>
      )}
      {onSelect && price.latest && (
        <button
          type="button"
          onClick={onSelect}
          aria-pressed={selected}
          className={cx("btn btn-sm mt-3 w-full", selected ? "btn-primario" : "btn-suave")}
        >
          {selected ? "Viendo en la gráfica" : "Ver gráfica"}
        </button>
      )}
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Selector de producto                                                 */
/* ------------------------------------------------------------------ */

export function ProductPicker({
  products,
  value,
  onChange,
  label = "Producto",
}: {
  products: ProductDTO[];
  value: string | null;
  onChange: (id: string) => void;
  label?: string;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="etiqueta">
        {label}
      </label>
      <select id={id} className="campo" value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
        {products.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.brand ? ` (${p.brand})` : ""} · {UNIT_LABEL[p.unit]}
          </option>
        ))}
      </select>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Calculadora de margen                                                */
/* ------------------------------------------------------------------ */

/** Redondea hacia arriba a múltiplos de $50 (precio de mostrador). */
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
