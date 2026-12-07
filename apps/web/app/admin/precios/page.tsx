"use client";

import { CalendarPlus, ClipboardPaste, Save, TableProperties, TriangleAlert, Undo2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { UNIT_LABEL, formatPct, pctChange, type PriceEntryInput } from "@arrox/shared";
import { AdminTitle } from "@/components/admin/admin-title";
import { ErrorState, LoadingBlock, Notice, Spinner, cx } from "@/components/ui";
import { api, errorMessage, type PriceGridDTO } from "@/lib/api";
import { addDaysIso, daysBetween, fmtShort, fmtThousands, parseCop, todayIso } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { CsvImport, alertText } from "./csv-import";

const ALERT_PCT = 5;
type Edits = Record<string, Record<string, string>>;

export default function AdminPrecios() {
  const [tab, setTab] = useState<"grid" | "csv">("grid");
  const [weeks, setWeeks] = useState(12);
  const grid = useApi(`grid:${weeks}`, () => api.admin.priceGrid(weeks));

  return (
    <>
      <AdminTitle kicker="Datos" title="Precios">
        <div role="tablist" aria-label="Forma de carga" className="flex rounded-full bg-papel-2 p-1">
          <button
            role="tab"
            type="button"
            aria-selected={tab === "grid"}
            onClick={() => setTab("grid")}
            className={cx("btn btn-sm", tab === "grid" ? "btn-primario" : "bg-transparent")}
          >
            <TableProperties aria-hidden="true" className="size-4" /> Cuadrícula
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={tab === "csv"}
            onClick={() => setTab("csv")}
            className={cx("btn btn-sm", tab === "csv" ? "btn-primario" : "bg-transparent")}
          >
            <ClipboardPaste aria-hidden="true" className="size-4" /> Pegar CSV
          </button>
        </div>
      </AdminTitle>

      {grid.loading && !grid.data ? (
        <LoadingBlock rows={2} />
      ) : grid.error ? (
        <ErrorState error={grid.error} onRetry={grid.reload} />
      ) : grid.data ? (
        tab === "grid" ? (
          <PriceGrid data={grid.data} weeks={weeks} onWeeks={setWeeks} onSaved={grid.reload} />
        ) : (
          <CsvImport products={grid.data.products} onImported={grid.reload} />
        )
      ) : null}
    </>
  );
}

function PriceGrid({
  data,
  weeks,
  onWeeks,
  onSaved,
}: {
  data: PriceGridDTO;
  weeks: number;
  onWeeks: (w: number) => void;
  onSaved: () => Promise<void>;
}) {
  const [edits, setEdits] = useState<Edits>({});
  const [extraDates, setExtraDates] = useState<string[]>([]);
  const [newDate, setNewDate] = useState(todayIso());
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ tone: "exito" | "error"; text: string } | null>(null);

  const dates = useMemo(() => [...new Set([...data.dates, ...extraDates])].sort(), [data.dates, extraDates]);
  const products = data.products;

  const original = useCallback((pid: string, date: string) => data.cells[pid]?.[date]?.priceCop ?? null, [data.cells]);
  const valueOf = useCallback(
    (pid: string, date: string): number | null => {
      const e = edits[pid]?.[date];
      if (e === undefined) return original(pid, date);
      return parseCop(e);
    },
    [edits, original],
  );

  const weekBefore = useCallback(
    (pid: string, date: string): number | null => {
      for (let i = dates.length - 1; i >= 0; i--) {
        const d = dates[i]!;
        if (daysBetween(d, date) >= 6) {
          const v = valueOf(pid, d);
          if (v) return v;
        }
      }
      return null;
    },
    [dates, valueOf],
  );

  const changes = useMemo(() => {
    const upserts: PriceEntryInput[] = [];
    const deletes: string[] = [];
    for (const [pid, row] of Object.entries(edits)) {
      for (const [date, text] of Object.entries(row)) {
        const n = parseCop(text);
        const orig = original(pid, date);
        if (n === null) {
          const entry = data.cells[pid]?.[date];
          if (entry) deletes.push(entry.id);
        } else if (n !== orig && n > 0) {
          upserts.push({ productId: pid, date, priceCop: n });
        }
      }
    }
    return { upserts, deletes };
  }, [edits, original, data.cells]);
  const dirty = changes.upserts.length + changes.deletes.length;

  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  function setCell(pid: string, date: string, text: string) {
    const n = parseCop(text);
    setEdits((prev) => ({ ...prev, [pid]: { ...prev[pid], [date]: n === null ? "" : fmtThousands(n) } }));
  }

  function addColumn(date: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    setExtraDates((prev) => (prev.includes(date) || data.dates.includes(date) ? prev : [...prev, date]));
    requestAnimationFrame(() => {
      const el = document.getElementById(`cell-0-${date}`);
      el?.focus();
      el?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
    });
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>, row: number, date: string) {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault();
      document.getElementById(`cell-${row + 1}-${date}`)?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      document.getElementById(`cell-${row - 1}-${date}`)?.focus();
    }
  }

  async function save() {
    setSaving(true);
    setResult(null);
    try {
      let created = 0;
      let updated = 0;
      let alertsSent = 0;
      if (changes.upserts.length) {
        const r = await api.admin.bulkPrices({ entries: changes.upserts });
        created = r.created;
        updated = r.updated;
        alertsSent = r.alertsSent;
      }
      for (const id of changes.deletes) await api.admin.deletePrice(id);
      setEdits({});
      setExtraDates([]);
      await onSaved();
      setResult({
        tone: "exito",
        text: `Guardado: ${created} nuevos, ${updated} actualizados${changes.deletes.length ? `, ${changes.deletes.length} borrados` : ""}.${alertText(alertsSent)}`,
      });
    } catch (err) {
      setResult({ tone: "error", text: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  }

  if (!products.length) {
    return <Notice tone="info">No hay productos activos. Crea productos primero en «Productos».</Notice>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="weeks" className="etiqueta">
            Semanas a mostrar
          </label>
          <select
            id="weeks"
            className="campo w-36"
            value={weeks}
            onChange={(e) => {
              if (dirty && !confirm("Tienes cambios sin guardar. ¿Descartarlos?")) return;
              setEdits({});
              onWeeks(Number(e.target.value));
            }}
          >
            {[4, 8, 12, 26, 52].map((w) => (
              <option key={w} value={w}>
                {w} semanas
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="newdate" className="etiqueta">
            Nueva columna
          </label>
          <div className="flex gap-2">
            <input
              id="newdate"
              type="date"
              className="campo w-44"
              value={newDate}
              max={addDaysIso(todayIso(), 1)}
              onChange={(e) => setNewDate(e.target.value)}
            />
            <button type="button" className="btn btn-borde" onClick={() => addColumn(newDate)}>
              <CalendarPlus aria-hidden="true" className="size-5" /> Agregar
            </button>
          </div>
        </div>
        <button type="button" className="btn btn-suave" onClick={() => addColumn(todayIso())}>
          Agregar «hoy»
        </button>
        <div className="ml-auto flex gap-2">
          <button
            type="button"
            className="btn btn-suave"
            disabled={!dirty || saving}
            onClick={() => {
              setEdits({});
              setExtraDates([]);
            }}
          >
            <Undo2 aria-hidden="true" className="size-5" /> Descartar
          </button>
          <button type="button" className="btn btn-primario" disabled={!dirty || saving} onClick={save}>
            {saving ? <Spinner /> : <Save aria-hidden="true" className="size-5" />}
            Guardar {dirty ? `(${dirty})` : ""}
          </button>
        </div>
      </div>

      {result && <Notice tone={result.tone}>{result.text}</Notice>}

      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-tinta-2">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-3.5 rounded bg-espiga-2" /> Cambio sin guardar
        </span>
        <span className="inline-flex items-center gap-1.5">
          <TriangleAlert aria-hidden="true" className="size-4 text-sube" /> Varía más de {ALERT_PCT} % contra la semana
          anterior: revisa la digitación
        </span>
        <span>Deja una celda vacía y guarda para borrar ese precio. Enter baja a la siguiente fila.</span>
      </p>

      <div className="tarjeta max-h-[70vh] overflow-auto">
        <table className="tabla num min-w-max">
          <thead>
            <tr>
              <th scope="col" className="!left-0 z-20 min-w-60 bg-papel-2" style={{ position: "sticky" }}>
                Producto
              </th>
              {dates.map((d) => (
                <th key={d} scope="col" className={cx("min-w-32 text-right", extraDates.includes(d) && "bg-espiga-50")}>
                  {fmtShort(d)}
                  <span className="block text-[0.7rem] font-normal normal-case tracking-normal text-tinta-3">{d}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {products.map((p, row) => (
              <tr key={p.id}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 bg-crudo text-left font-normal normal-case tracking-normal text-tinta"
                >
                  <span className="block font-bold">{p.name}</span>
                  <span className="text-xs text-tinta-2">
                    {p.slug} · {UNIT_LABEL[p.unit]}
                  </span>
                </th>
                {dates.map((d) => {
                  const edited = edits[p.id]?.[d];
                  const orig = original(p.id, d);
                  const v = valueOf(p.id, d);
                  const isDirty = edited !== undefined && parseCop(edited) !== orig;
                  const prev = v ? weekBefore(p.id, d) : null;
                  const pct = v && prev ? pctChange(prev, v) : null;
                  const alert = pct !== null && Math.abs(pct) > ALERT_PCT;
                  const id = `cell-${row}-${d}`;
                  return (
                    <td key={d} className="p-1">
                      <div className="relative">
                        <input
                          id={id}
                          inputMode="numeric"
                          autoComplete="off"
                          aria-label={`${p.name}, ${d}`}
                          aria-invalid={alert || undefined}
                          aria-describedby={alert ? `${id}-alert` : undefined}
                          title={alert ? `Varía ${formatPct(pct)} contra la semana anterior` : undefined}
                          value={edited ?? fmtThousands(orig)}
                          onChange={(e) => setCell(p.id, d, e.target.value)}
                          onKeyDown={(e) => onKey(e, row, d)}
                          onFocus={(e) => e.currentTarget.select()}
                          className={cx(
                            "h-11 w-32 rounded-lg border-2 bg-white px-2 text-right font-bold outline-none focus:border-arrozal",
                            isDirty ? "border-espiga bg-espiga-50" : "border-transparent hover:border-linea",
                            alert && "!border-sube pr-7 text-sube-2",
                          )}
                        />
                        {alert && (
                          <span
                            id={`${id}-alert`}
                            className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2"
                          >
                            <TriangleAlert aria-hidden="true" className="size-4 text-sube" />
                            <span className="sr-only">Variación de {formatPct(pct)} contra la semana anterior</span>
                          </span>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
