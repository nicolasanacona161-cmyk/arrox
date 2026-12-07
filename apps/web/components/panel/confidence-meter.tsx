import { cx } from "../ui";

function confidenceLabel(c: number): { text: string; tone: string } {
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
        <div
          className={cx("h-full rounded-full", inverted ? "bg-espiga-2" : "bg-arrozal")}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
