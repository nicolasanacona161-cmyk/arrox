"use client";

import { CircleCheck, CircleX, Upload } from "lucide-react";
import { useMemo, useState } from "react";
import { formatCop, isoDate, type PriceEntryInput, type ProductDTO } from "@arrox/shared";
import { Notice, Spinner, cx } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { parseCop } from "@/lib/format";

interface Row {
  line: number;
  raw: string;
  date: string;
  slug: string;
  priceCop: number | null;
  product?: ProductDTO;
  error?: string;
}

function validDate(s: string) {
  if (!isoDate.safeParse(s).success) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function parse(text: string, products: ProductDTO[]): Row[] {
  const bySlug = new Map(products.map((p) => [p.slug, p]));
  const seen = new Set<string>();
  const rows: Row[] = [];
  text.split(/\r?\n/).forEach((rawLine, i) => {
    const raw = rawLine.trim();
    if (!raw || raw.startsWith("#")) return;
    const sep = raw.includes("\t") ? "\t" : raw.includes(";") ? ";" : ",";
    const parts = raw.split(sep).map((x) => x.trim().replace(/^"|"$/g, ""));
    if (i === 0 && /fecha/i.test(parts[0] ?? "")) return;
    // Con coma como separador, el precio puede traer comas de miles: se une el resto.
    const [date = "", slug = "", ...rest] = parts;
    const priceText = rest.join(sep === "," ? "" : sep);
    const row: Row = { line: i + 1, raw, date, slug: slug.toLowerCase(), priceCop: parseCop(priceText) };
    row.product = bySlug.get(row.slug);
    if (!validDate(date)) row.error = "Fecha inválida (usa AAAA-MM-DD)";
    else if (!row.product) row.error = `No existe el producto «${slug}»`;
    else if (!row.priceCop || row.priceCop <= 0 || row.priceCop > 100_000_000) row.error = "Precio inválido";
    else {
      const key = `${row.slug}|${date}`;
      if (seen.has(key)) row.error = "Fila repetida (mismo producto y fecha)";
      seen.add(key);
    }
    rows.push(row);
  });
  return rows;
}

export function CsvImport({ products, onImported }: { products: ProductDTO[]; onImported: () => Promise<void> }) {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ tone: "exito" | "error"; text: string } | null>(null);
  const rows = useMemo(() => parse(text, products), [text, products]);
  const valid = rows.filter((r) => !r.error);
  const invalid = rows.length - valid.length;

  async function importar() {
    setLoading(true);
    setResult(null);
    try {
      const entries: PriceEntryInput[] = valid.map((r) => ({
        productId: r.product!.id,
        date: r.date,
        priceCop: r.priceCop!,
      }));
      let created = 0;
      let updated = 0;
      let alertsSent = 0;
      for (let i = 0; i < entries.length; i += 2000) {
        const r = await api.admin.bulkPrices({ entries: entries.slice(i, i + 2000) });
        created += r.created;
        updated += r.updated;
        alertsSent += r.alertsSent;
      }
      setResult({
        tone: "exito",
        text: `Importado: ${created} nuevos y ${updated} actualizados.${alertText(alertsSent)}`,
      });
      setText("");
      await onImported();
    } catch (err) {
      setResult({ tone: "error", text: errorMessage(err) });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_1.2fr]">
      <div className="space-y-4">
        <div>
          <label htmlFor="csv" className="etiqueta">
            Pega aquí las filas: <code className="rounded bg-papel-2 px-1.5">fecha,slug,precio</code>
          </label>
          <textarea
            id="csv"
            rows={14}
            spellCheck={false}
            className="campo num font-mono text-sm"
            placeholder={"2026-12-07,blanco-corriente-bulto,98000\n2026-12-07,diana-bulto,121500"}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <p className="mt-1 text-sm text-tinta-2">
            Acepta coma, punto y coma o tabulador (puedes copiar desde Excel). Si ya existe el precio de ese día, se
            actualiza.
          </p>
        </div>
        <details className="rounded-xl bg-papel-2 p-3 text-sm">
          <summary className="cursor-pointer font-bold">Slugs disponibles ({products.length})</summary>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2">
            {products.map((p) => (
              <li key={p.id}>
                <code className="font-bold">{p.slug}</code> <span className="text-tinta-2">· {p.name}</span>
              </li>
            ))}
          </ul>
        </details>
        {result && <Notice tone={result.tone}>{result.text}</Notice>}
        <button
          type="button"
          className="btn btn-primario w-full"
          disabled={!valid.length || invalid > 0 || loading}
          onClick={importar}
        >
          {loading ? <Spinner /> : <Upload aria-hidden="true" className="size-5" />}
          Importar {valid.length} {valid.length === 1 ? "fila" : "filas"}
        </button>
        {invalid > 0 && (
          <p className="text-sm font-bold text-sube" role="status">
            Corrige las {invalid} filas con error antes de importar.
          </p>
        )}
      </div>

      <section aria-label="Vista previa" className="tarjeta overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <h2 className="text-xl">Vista previa</h2>
          {rows.length > 0 && (
            <p className="text-sm">
              <span className="font-bold text-baja">{valid.length} válidas</span>
              {invalid > 0 && <span className="font-bold text-sube"> · {invalid} con error</span>}
            </p>
          )}
        </div>
        {rows.length === 0 ? (
          <p className="px-4 pb-6 text-tinta-2">Pega datos para ver la vista previa.</p>
        ) : (
          <div className="max-h-[28rem] overflow-auto">
            <table className="tabla num">
              <thead>
                <tr>
                  <th scope="col">Línea</th>
                  <th scope="col">Fecha</th>
                  <th scope="col">Producto</th>
                  <th scope="col" className="text-right">
                    Precio
                  </th>
                  <th scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line} className={cx(r.error && "bg-sube-50/60")}>
                    <td className="text-tinta-3">{r.line}</td>
                    <td>{r.date || "—"}</td>
                    <td>{r.product?.name ?? r.slug ?? "—"}</td>
                    <td className="text-right font-bold">{r.priceCop ? formatCop(r.priceCop) : "—"}</td>
                    <td>
                      {r.error ? (
                        <span className="inline-flex items-center gap-1 text-sm font-bold text-sube">
                          <CircleX aria-hidden="true" className="size-4" /> {r.error}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-sm font-bold text-baja">
                          <CircleCheck aria-hidden="true" className="size-4" /> OK
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export function alertText(n: number): string {
  if (n === 0) return "";
  return n === 1 ? " Se envió 1 alarma de precio." : ` Se enviaron ${n} alarmas de precio.`;
}
