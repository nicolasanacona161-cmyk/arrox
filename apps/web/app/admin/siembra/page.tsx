"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { plantingIntentionSchema, type PlantingReportDTO } from "@arrox/shared";
import { AdminTitle } from "@/components/admin/admin-title";
import { periodText } from "@/components/panel/planting-card";
import { Badge, EmptyState, ErrorState, Field, LoadingBlock, Modal, Notice, SubmitButton, cx } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { fmtDate, fmtThousands, parseCop, todayIso } from "@/lib/format";
import { apiFieldErrors, validate } from "@/lib/forms";
import { useApi } from "@/lib/use-api";

const pct = (n: number | null) => {
  if (n === null) return "—";
  const r = Math.abs(n).toFixed(1);
  return `${Number(r) === 0 ? "" : n > 0 ? "+" : "−"}${r.replace(".", ",")} %`;
};

export default function AdminSiembra() {
  const q = useApi("admin-planting", api.admin.planting);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function remove(r: PlantingReportDTO) {
    if (!window.confirm(`¿Borrar la intención de siembra del ${periodText(r.period)}?`)) return;
    setErr(null);
    try {
      await api.admin.deletePlanting(r.id);
      q.setData((prev) => (prev ?? []).filter((x) => x.id !== r.id));
      setMsg(`Borrada la intención del ${periodText(r.period)}.`);
    } catch (e) {
      setErr(errorMessage(e));
    }
  }

  return (
    <>
      <AdminTitle kicker="Contexto del mercado" title="Siembra de arroz">
        <button type="button" className="btn btn-primario" onClick={() => setOpen(true)}>
          <Plus aria-hidden="true" className="size-5" /> Cargar intención de siembra
        </button>
      </AdminTitle>

      <Notice className="mb-4">
        Las hectáreas sembradas por semestre salen de la Encuesta Nacional de Arroz Mecanizado (DANE y Fedearroz). Se
        actualizan con <code>npm run db:import-enam</code> cuando el DANE publica (agosto y febrero). Aquí puede cargar
        la intención o proyección de siembra que anuncien Fedearroz o el Ministerio antes de que el DANE la mida. La
        predicción solo usa la siembra si en el examen con datos reales mejora el error; el tendero la ve como contexto
        en su panel.
      </Notice>
      {msg && (
        <Notice tone="exito" className="mb-4">
          {msg}
        </Notice>
      )}
      {err && (
        <Notice tone="error" className="mb-4">
          {err}
        </Notice>
      )}

      {q.loading && !q.data ? (
        <LoadingBlock rows={4} />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.reload} />
      ) : !q.data?.length ? (
        <EmptyState title="Aún no hay datos de siembra">
          Cárguelos con <code>npm run db:import-enam</code>: trae la serie del DANE desde el año 2000.
        </EmptyState>
      ) : (
        <div className="tarjeta overflow-x-auto">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Semestre</th>
                <th scope="col">Tipo</th>
                <th scope="col" className="num">
                  Hectáreas sembradas
                </th>
                <th scope="col" className="num">
                  Frente al año anterior
                </th>
                <th scope="col" className="num">
                  Producción (t paddy)
                </th>
                <th scope="col">Se supo el</th>
                <th scope="col">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((r) => (
                <tr key={r.id}>
                  <td className="font-bold">{r.period}</td>
                  <td>
                    {r.kind === "OFFICIAL" ? (
                      <Badge className="border-baja/30 bg-baja-50 text-baja">DANE</Badge>
                    ) : (
                      <Badge className="border-alerta/40 bg-alerta-50 text-tinta">Intención</Badge>
                    )}
                    {r.kind === "INTENTION" && (
                      <p className="mt-1 text-sm text-tinta-2">
                        {r.source}
                        {r.notes ? ` · ${r.notes}` : ""}
                      </p>
                    )}
                  </td>
                  <td className="num">{fmtThousands(r.plantedHa)}</td>
                  <td
                    className={cx(
                      "num",
                      r.changePct !== null && r.changePct <= -10 && "font-bold text-sube",
                      r.changePct !== null && r.changePct >= 10 && "font-bold text-baja",
                    )}
                  >
                    {pct(r.changePct)}
                  </td>
                  <td className="num">{r.productionT ? fmtThousands(r.productionT) : "—"}</td>
                  <td className="text-sm">{fmtDate(r.publishedAt)}</td>
                  <td>
                    {r.kind === "INTENTION" && (
                      <button
                        type="button"
                        className="btn btn-suave btn-sm"
                        onClick={() => void remove(r)}
                        aria-label={`Borrar la intención del ${periodText(r.period)}`}
                      >
                        <Trash2 aria-hidden="true" className="size-4" /> Borrar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Intención de siembra">
        {open && (
          <IntentionForm
            onSaved={(label) => {
              setMsg(`Guardada la intención del ${label}.`);
              setOpen(false);
              q.reload();
            }}
          />
        )}
      </Modal>
    </>
  );
}

function IntentionForm({ onSaved }: { onSaved: (label: string) => void }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const now = new Date();
  const nextSemester = now.getMonth() < 6 ? 2 : 1;
  const nextYear = nextSemester === 1 ? now.getFullYear() + 1 : now.getFullYear();

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const v = validate(plantingIntentionSchema, {
      year: Number(fd.get("year")),
      semester: Number(fd.get("semester")),
      plantedHa: parseCop(String(fd.get("plantedHa") ?? "")) ?? 0,
      publishedAt: String(fd.get("publishedAt") ?? ""),
      source: String(fd.get("source") ?? ""),
      notes: String(fd.get("notes") ?? "").trim() || undefined,
    });
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setErrors({});
    setFormError(null);
    setLoading(true);
    try {
      await api.admin.saveIntention(v.data);
      onSaved(periodText(`${v.data.year}-${v.data.semester === 1 ? "I" : "II"}`));
    } catch (err) {
      setErrors(apiFieldErrors(err));
      setFormError(errorMessage(err));
      setLoading(false);
    }
  }

  const d = (k: string, hint?: boolean) => (errors[k] ? `${k}-error` : hint ? `${k}-hint` : undefined);

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError && <Notice tone="error">{formError}</Notice>}
      <p className="text-tinta-2">
        Si ya hay una intención para ese semestre, se reemplaza. Cuando el DANE publique la medición, el panel mostrará
        la del DANE.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="year" label="Año" error={errors.year}>
          <input
            id="year"
            name="year"
            type="number"
            min={2000}
            max={2100}
            defaultValue={nextYear}
            className="campo num"
            aria-invalid={!!errors.year}
            aria-describedby={d("year")}
          />
        </Field>
        <Field id="semester" label="Semestre" error={errors.semester}>
          <select id="semester" name="semester" defaultValue={nextSemester} className="campo">
            <option value={1}>Primero (enero a junio)</option>
            <option value={2}>Segundo (julio a diciembre)</option>
          </select>
        </Field>
        <Field id="plantedHa" label="Hectáreas que se espera sembrar" error={errors.plantedHa} hint="Total nacional">
          <input
            id="plantedHa"
            name="plantedHa"
            inputMode="numeric"
            placeholder="350.000"
            className="campo num"
            aria-invalid={!!errors.plantedHa}
            aria-describedby={d("plantedHa", true)}
          />
        </Field>
        <Field id="publishedAt" label="Fecha del anuncio" error={errors.publishedAt}>
          <input
            id="publishedAt"
            name="publishedAt"
            type="date"
            defaultValue={todayIso()}
            className="campo"
            aria-invalid={!!errors.publishedAt}
            aria-describedby={d("publishedAt")}
          />
        </Field>
      </div>
      <Field id="source" label="Fuente" error={errors.source} hint="Ej.: Fedearroz, MinAgricultura">
        <input
          id="source"
          name="source"
          placeholder="Fedearroz"
          className="campo"
          aria-invalid={!!errors.source}
          aria-describedby={d("source", true)}
        />
      </Field>
      <Field id="notes" label="Nota (opcional)" error={errors.notes}>
        <input id="notes" name="notes" placeholder="Enlace o detalle del anuncio" className="campo" />
      </Field>
      <div className="flex justify-end">
        <SubmitButton loading={loading}>Guardar intención</SubmitButton>
      </div>
    </form>
  );
}
