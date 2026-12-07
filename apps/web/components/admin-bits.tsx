"use client";

import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { cx } from "./ui";

export function AdminTitle({ title, children, kicker }: { title: string; children?: ReactNode; kicker?: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-linea pb-4">
      <div>
        {kicker && <p className="sello text-espiga-900">{kicker}</p>}
        <h1 className="mt-1 text-3xl sm:text-4xl">{title}</h1>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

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

/** Búsqueda con espera (debounce) de 350 ms. */
export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const [text, setText] = useState(value);
  const id = useId();
  useEffect(() => {
    const t = setTimeout(() => {
      if (text !== value) onChange(text);
    }, 350);
    return () => clearTimeout(t);
  }, [text, value, onChange]);
  return (
    <div className="relative w-full sm:w-80">
      <label htmlFor={id} className="sr-only">
        {placeholder}
      </label>
      <Search aria-hidden="true" className="absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-tinta-3" />
      <input id={id} type="search" className="campo pl-11" placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} />
    </div>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <nav aria-label="Paginación" className="flex flex-wrap items-center justify-between gap-3 pt-4">
      <p className="text-sm text-tinta-2">
        {total === 0 ? "Sin resultados" : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} de ${total}`}
      </p>
      <div className="flex items-center gap-2">
        <button type="button" className="btn btn-suave btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft aria-hidden="true" className="size-4" /> Anterior
        </button>
        <span className="num text-sm" aria-current="page">
          {page} / {pages}
        </span>
        <button type="button" className="btn btn-suave btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Siguiente <ChevronRight aria-hidden="true" className="size-4" />
        </button>
      </div>
    </nav>
  );
}
