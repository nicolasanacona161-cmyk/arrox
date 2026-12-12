import type { ReactNode } from "react";
import { cx } from "../ui";

export function StatCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "default" | "verde" | "espiga" | "alerta";
}) {
  return (
    <div
      className={cx(
        "rounded-2xl border p-5",
        tone === "default" && "border-linea bg-crudo",
        tone === "verde" && "border-arrozal bg-arrozal text-crudo",
        tone === "espiga" && "border-espiga/50 bg-espiga-50",
        tone === "alerta" && "border-alerta/40 bg-alerta-50",
      )}
    >
      <p className={cx("text-sm font-bold", tone === "verde" ? "text-crudo/80" : "text-tinta-2")}>{label}</p>
      <p className="num mt-1 font-display text-3xl leading-tight">{value}</p>
      {hint && <p className={cx("mt-1 text-sm", tone === "verde" ? "text-crudo/80" : "text-tinta-2")}>{hint}</p>}
    </div>
  );
}
