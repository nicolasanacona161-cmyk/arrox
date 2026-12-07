import { ArrowDownRight, ArrowRight, ArrowUpRight, CalendarDays, Clock, ShoppingBasket } from "lucide-react";
import { formatCop, formatPct, type ForecastDTO, type ForecastItemDTO, type Trend } from "@arrox/shared";
import { fmtDate, fmtDayMonth } from "@/lib/format";
import { cx } from "../ui";
import { ConfidenceMeter } from "./confidence-meter";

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

// expectedDate es cuándo cruza el umbral; el porcentaje total es al final del horizonte.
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

export function ForecastHero({ forecast, item }: { forecast: ForecastDTO; item: ForecastItemDTO | null }) {
  const t = item ? TREND_UI[item.trend] : TREND_UI.STABLE;
  return (
    <section
      aria-labelledby="pred-titulo"
      className="relative overflow-hidden rounded-[1.75rem] bg-arrozal p-5 text-crudo shadow-[var(--shadow-hondo)] sm:p-7"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 200 200"
        className="absolute -right-10 -top-10 size-56 text-arrozal-2 opacity-70"
      >
        {Array.from({ length: 7 }).map((_, i) => (
          <ellipse
            key={i}
            cx={100}
            cy={40}
            rx={10}
            ry={26}
            fill="currentColor"
            transform={`rotate(${i * 26 - 78} 100 120)`}
          />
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
          <p className="mt-2 text-sm font-bold text-alerta">
            La confianza de esta predicción es baja: tómala con cautela.
          </p>
        )}
      </div>
    </section>
  );
}
