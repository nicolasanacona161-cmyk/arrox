import { CATEGORY_LABEL, UNIT_LABEL, formatCop, type CurrentPriceDTO } from "@arrox/shared";
import { fmtDayMonth } from "@/lib/format";
import { ChangePill, cx } from "../ui";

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
            {price.change7dPct !== null && <ChangePill pct={price.change7dPct} label="7 d" size="sm" />}
            {price.change30dPct !== null && <ChangePill pct={price.change30dPct} label="30 d" size="sm" />}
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
