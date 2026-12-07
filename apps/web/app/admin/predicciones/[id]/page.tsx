"use client";

import { ArrowLeft, Ban, Check, CircleCheck, Megaphone, Save, Sparkles } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  ACCESS_STATUSES,
  UNIT_LABEL,
  formatCop,
  formatPct,
  pctChange,
  type EditForecastInput,
  type ForecastDTO,
  type ForecastItemDTO,
  type ForecastPointDTO,
} from "@arrox/shared";
import { AdminTitle } from "@/components/admin/admin-title";
import { ConfidenceMeter } from "@/components/panel/confidence-meter";
import { PriceChart } from "@/components/price-chart";
import {
  ChangePill,
  ErrorState,
  ForecastBadge,
  LoadingBlock,
  Modal,
  Notice,
  Skeleton,
  Spinner,
  cx,
} from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { addDaysIso, fmtDateTime, fmtDayMonth, fmtThousands, parseCop } from "@/lib/format";
import { useApi } from "@/lib/use-api";

interface ItemDraft {
  predictedPrice: string;
  expectedDate: string;
  adminNote: string;
}

function modelFinal(item: ForecastItemDTO) {
  return item.modelPrice;
}

function rampTo(series: ForecastPointDTO[], target: number): ForecastPointDTO[] {
  const last = series[series.length - 1]?.price;
  if (!last || last === target) return series;
  const ratio = target / last;
  return series.map((p, i) => {
    const f = 1 + (ratio - 1) * ((i + 1) / series.length);
    return {
      date: p.date,
      price: Math.round(p.price * f),
      lower: Math.round(p.lower * f),
      upper: Math.round(p.upper * f),
    };
  });
}

export default function AdminPrediccionDetalle() {
  const { id } = useParams<{ id: string }>();
  const q = useApi(`admin-forecast:${id}`, () => api.admin.forecast(id));

  return (
    <>
      <Link href="/admin/predicciones" className="enlace mb-3 inline-flex min-h-11 items-center gap-1.5">
        <ArrowLeft aria-hidden="true" className="size-4" /> Predicciones
      </Link>
      {q.loading && !q.data ? (
        <LoadingBlock rows={4} />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.reload} />
      ) : q.data ? (
        <Review key={q.data.id + q.data.status} forecast={q.data} onChange={(f) => q.setData(f)} />
      ) : null}
    </>
  );
}

function Stepper({ status }: { status: ForecastDTO["status"] }) {
  const steps = [
    { key: "DRAFT", label: "Borrador", hint: "Revisa y edita" },
    { key: "APPROVED", label: "Aprobada", hint: "Lista para salir" },
    { key: "PUBLISHED", label: "Publicada", hint: "La ven los tenderos" },
  ] as const;
  const idx =
    status === "DRAFT" ? 0 : status === "APPROVED" ? 1 : status === "PUBLISHED" || status === "ARCHIVED" ? 2 : -1;
  return (
    <ol aria-label="Flujo de la predicción" className="grid grid-cols-3 gap-2">
      {steps.map((s, i) => {
        const done = idx > i || (idx === 2 && i === 2);
        const current = idx === i;
        return (
          <li
            key={s.key}
            aria-current={current ? "step" : undefined}
            className={cx(
              "relative flex items-center gap-3 rounded-2xl border-2 p-3",
              current && status !== "PUBLISHED"
                ? "border-arrozal bg-arrozal-50"
                : done
                  ? "border-baja/40 bg-baja-50"
                  : "border-linea bg-crudo",
              status === "REJECTED" && "opacity-50",
            )}
          >
            <span
              className={cx(
                "grid size-9 shrink-0 place-items-center rounded-full font-bold",
                done ? "bg-baja text-white" : current ? "bg-arrozal text-crudo" : "bg-papel-2 text-tinta-2",
              )}
            >
              {done ? <Check aria-hidden="true" className="size-5" /> : i + 1}
            </span>
            <span className="min-w-0">
              <span className="block font-bold">{s.label}</span>
              <span className="hidden text-sm text-tinta-2 sm:block">{s.hint}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Review({ forecast, onChange }: { forecast: ForecastDTO; onChange: (f: ForecastDTO) => void }) {
  const editable = forecast.status === "DRAFT";
  const [headline, setHeadline] = useState(forecast.headline);
  const [summary, setSummary] = useState(forecast.summary);
  const initialDrafts = useMemo(
    () =>
      Object.fromEntries(
        forecast.items.map((i) => [
          i.id,
          {
            predictedPrice: fmtThousands(i.predictedPrice),
            expectedDate: i.expectedDate ?? "",
            adminNote: i.adminNote ?? "",
          },
        ]),
      ) as Record<string, ItemDraft>,
    [forecast.items],
  );
  const [drafts, setDrafts] = useState(initialDrafts);
  useEffect(() => setDrafts(initialDrafts), [initialDrafts]);

  const [busy, setBusy] = useState<null | "save" | "approve" | "publish" | "reject">(null);
  const [msg, setMsg] = useState<{ tone: "exito" | "error"; text: string } | null>(null);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");

  const stats = useApi(forecast.status === "APPROVED" ? "admin-stats" : null, api.admin.stats);
  const audience = stats.data ? ACCESS_STATUSES.reduce((a, s) => a + (stats.data!.subscriptions[s] ?? 0), 0) : null;

  const patch: EditForecastInput = useMemo(() => {
    const items: NonNullable<EditForecastInput["items"]> = [];
    for (const it of forecast.items) {
      const d = drafts[it.id];
      if (!d) continue;
      const change: NonNullable<EditForecastInput["items"]>[number] = { id: it.id };
      const price = parseCop(d.predictedPrice);
      if (price && price !== it.predictedPrice) change.predictedPrice = price;
      const date = d.expectedDate || null;
      if (date !== (it.expectedDate ?? null)) change.expectedDate = date;
      const note = d.adminNote.trim() || null;
      if (note !== (it.adminNote ?? null)) change.adminNote = note;
      if (Object.keys(change).length > 1) items.push(change);
    }
    const out: EditForecastInput = {};
    if (headline.trim() !== forecast.headline) out.headline = headline.trim();
    if (summary.trim() !== forecast.summary) out.summary = summary.trim();
    if (items.length) out.items = items;
    return out;
  }, [drafts, headline, summary, forecast]);
  const dirty = Object.keys(patch).length > 0;
  const headlineError =
    headline.trim().length < 5 ? "Mínimo 5 caracteres" : headline.trim().length > 160 ? "Máximo 160 caracteres" : null;

  async function act(kind: NonNullable<typeof busy>, fn: () => Promise<ForecastDTO>, ok: string) {
    setBusy(kind);
    setMsg(null);
    try {
      const f = await fn();
      onChange(f);
      setMsg({ tone: "exito", text: ok });
      return true;
    } catch (err) {
      setMsg({ tone: "error", text: errorMessage(err) });
      return false;
    } finally {
      setBusy(null);
    }
  }

  const save = () => act("save", () => api.admin.editForecast(forecast.id, patch), "Cambios guardados.");
  const approve = async () => {
    if (dirty) {
      const okSave = await act("save", () => api.admin.editForecast(forecast.id, patch), "Cambios guardados.");
      if (!okSave) return;
    }
    await act("approve", () => api.admin.approveForecast(forecast.id), "Predicción aprobada. Ya puedes publicarla.");
  };

  return (
    <div className="space-y-6 pb-28">
      <AdminTitle kicker="Revisión" title={forecast.status === "DRAFT" ? "Revisar borrador" : "Predicción"}>
        <ForecastBadge status={forecast.status} />
      </AdminTitle>

      <Stepper status={forecast.status} />

      {forecast.status === "REJECTED" && (
        <Notice tone="error" title="Predicción rechazada">
          {forecast.rejectedReason ?? "Sin motivo registrado."}
        </Notice>
      )}
      {forecast.status === "ARCHIVED" && (
        <Notice tone="info">Esta predicción fue reemplazada por otra publicada más reciente.</Notice>
      )}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <Meta
          label="Creada"
          value={`${fmtDateTime(forecast.createdAt)}${forecast.createdBy ? ` · ${forecast.createdBy.name}` : ""}`}
        />
        <Meta label="Horizonte" value={`${forecast.horizonWeeks} semanas`} />
        <Meta
          label="Aprobada"
          value={
            forecast.approvedAt
              ? `${fmtDateTime(forecast.approvedAt)}${forecast.approvedBy ? ` · ${forecast.approvedBy.name}` : ""}`
              : "—"
          }
        />
        <Meta label="Publicada" value={fmtDateTime(forecast.publishedAt)} />
      </dl>

      <section aria-labelledby="textos" className="tarjeta space-y-4 p-5">
        <h2 id="textos" className="text-2xl">
          Lo que verán los tenderos
        </h2>
        <div>
          <label htmlFor="headline" className="etiqueta">
            Titular
          </label>
          <input
            id="headline"
            className="campo font-display text-xl"
            value={headline}
            disabled={!editable}
            maxLength={160}
            onChange={(e) => setHeadline(e.target.value)}
            aria-invalid={!!headlineError}
            aria-describedby="headline-help"
          />
          <p
            id="headline-help"
            className={cx("mt-1 text-sm", headlineError && editable ? "font-bold text-sube" : "text-tinta-2")}
          >
            {headlineError && editable
              ? headlineError
              : `${headline.trim().length}/160 · Frase corta y clara, sin jerga.`}
          </p>
        </div>
        <div>
          <label htmlFor="summary" className="etiqueta">
            Resumen
          </label>
          <textarea
            id="summary"
            rows={5}
            className="campo"
            value={summary}
            disabled={!editable}
            maxLength={4000}
            onChange={(e) => setSummary(e.target.value)}
          />
        </div>
      </section>

      <h2 className="text-2xl">Productos ({forecast.items.length})</h2>
      <div className="space-y-5">
        {forecast.items.map((it) => (
          <ItemReview
            key={it.id}
            item={it}
            createdAt={forecast.createdAt}
            editable={editable}
            draft={drafts[it.id]!}
            onDraft={(d) => setDrafts((prev) => ({ ...prev, [it.id]: d }))}
          />
        ))}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-linea bg-crudo/95 px-4 py-3 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-end gap-2">
          {dirty && editable && (
            <span className="mr-auto text-sm font-bold text-alerta">Tienes cambios sin guardar</span>
          )}
          {(forecast.status === "DRAFT" || forecast.status === "APPROVED") && (
            <button
              type="button"
              className="btn btn-borde !border-sube !text-sube"
              disabled={busy !== null}
              onClick={() => setRejectOpen(true)}
            >
              <Ban aria-hidden="true" className="size-5" /> Rechazar
            </button>
          )}
          {editable && (
            <>
              <button
                type="button"
                className="btn btn-suave"
                disabled={!dirty || !!headlineError || busy !== null}
                onClick={save}
              >
                {busy === "save" ? <Spinner /> : <Save aria-hidden="true" className="size-5" />} Guardar
              </button>
              <button
                type="button"
                className="btn btn-primario"
                disabled={!!headlineError || busy !== null}
                onClick={approve}
              >
                {busy === "approve" ? <Spinner /> : <CircleCheck aria-hidden="true" className="size-5" />}
                {dirty ? "Guardar y aprobar" : "Aprobar"}
              </button>
            </>
          )}
          {forecast.status === "APPROVED" && (
            <button
              type="button"
              className="btn btn-espiga"
              disabled={busy !== null}
              onClick={() => setConfirmPublish(true)}
            >
              <Megaphone aria-hidden="true" className="size-5" /> Publicar
            </button>
          )}
        </div>
      </div>

      <Modal
        open={confirmPublish}
        onClose={() => busy === null && setConfirmPublish(false)}
        title="¿Publicar esta predicción?"
      >
        <p className="text-tinta-2">
          {stats.loading ? (
            <Skeleton className="h-5 w-64" />
          ) : audience !== null ? (
            <>
              Le llegará a{" "}
              <strong className="num text-tinta">
                {audience} {audience === 1 ? "tendero" : "tenderos"}
              </strong>{" "}
              con acceso (aviso en la campanita).
            </>
          ) : (
            "Les llegará a todos los tenderos con acceso."
          )}{" "}
          La predicción publicada anterior pasará a archivada. Esta acción no se puede deshacer.
        </p>
        <p className="mt-3 rounded-xl bg-papel-2 p-3 font-display text-lg">«{forecast.headline}»</p>
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="btn btn-suave"
            disabled={busy !== null}
            onClick={() => setConfirmPublish(false)}
          >
            Todavía no
          </button>
          <button
            type="button"
            className="btn btn-espiga"
            disabled={busy !== null}
            onClick={async () => {
              const ok = await act(
                "publish",
                () => api.admin.publishForecast(forecast.id),
                "¡Publicada! Los tenderos ya la pueden ver.",
              );
              if (ok) setConfirmPublish(false);
            }}
          >
            {busy === "publish" ? <Spinner /> : <Megaphone aria-hidden="true" className="size-5" />} Sí, publicar
          </button>
        </div>
      </Modal>

      <Modal open={rejectOpen} onClose={() => busy === null && setRejectOpen(false)} title="Rechazar predicción">
        <label htmlFor="reason" className="etiqueta">
          Motivo (queda en la auditoría)
        </label>
        <textarea
          id="reason"
          rows={4}
          className="campo"
          value={reason}
          maxLength={500}
          onChange={(e) => setReason(e.target.value)}
        />
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-suave" disabled={busy !== null} onClick={() => setRejectOpen(false)}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-peligro"
            disabled={reason.trim().length < 3 || busy !== null}
            onClick={async () => {
              const ok = await act(
                "reject",
                () => api.admin.rejectForecast(forecast.id, reason.trim()),
                "Predicción rechazada.",
              );
              if (ok) setRejectOpen(false);
            }}
          >
            {busy === "reject" && <Spinner />} Rechazar
          </button>
        </div>
      </Modal>
    </div>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-papel-2/70 p-3">
      <dt className="text-tinta-2">{label}</dt>
      <dd className="font-bold">{value}</dd>
    </div>
  );
}

function ItemReview({
  item,
  createdAt,
  editable,
  draft,
  onDraft,
}: {
  item: ForecastItemDTO;
  createdAt: string;
  editable: boolean;
  draft: ItemDraft;
  onDraft: (d: ItemDraft) => void;
}) {
  const from = addDaysIso(createdAt.slice(0, 10), -180);
  const hist = useApi(`ah:${item.product.id}:${from}`, () => api.history(item.product.id, from));
  const model = modelFinal(item);
  const edited = parseCop(draft.predictedPrice) ?? item.predictedPrice;
  const changed = edited !== model;
  const editedPct = item.currentPrice ? pctChange(item.currentPrice, edited) : item.changePct;
  const series = changed ? rampTo(item.series, edited) : item.series;
  const pid = `it-${item.id}`;

  return (
    <article className="tarjeta overflow-hidden">
      <div className="grid gap-5 p-5 xl:grid-cols-[1.4fr_1fr]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-sans text-lg font-bold">{item.product.name}</h3>
              <p className="text-sm text-tinta-2">
                {item.product.slug} · {UNIT_LABEL[item.product.unit]} · método {item.method}
              </p>
            </div>
            <ChangePill pct={editedPct} />
          </div>
          <div className="mt-3">
            {hist.loading && !hist.data ? (
              <Skeleton className="h-[240px]" />
            ) : hist.error ? (
              <ErrorState error={hist.error} onRetry={hist.reload} />
            ) : (
              <PriceChart
                history={hist.data ?? []}
                forecast={series}
                modelSeries={changed ? item.series : undefined}
                trend={editedPct >= 2 ? "UP" : editedPct <= -2 ? "DOWN" : "STABLE"}
                height={240}
                label={`Historial y pronóstico de ${item.product.name}`}
              />
            )}
          </div>
          {item.explanation.length > 0 && (
            <details className="mt-3 rounded-xl bg-papel-2/70 p-3 text-sm">
              <summary className="cursor-pointer font-bold">
                Explicación y diagnóstico del modelo ({item.explanation.length})
              </summary>
              <ul className="mt-2 space-y-1">
                {item.explanation.map((e, i) => (
                  <li key={i} className="flex gap-2">
                    <Sparkles aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-espiga" /> {e}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>

        <div className="space-y-4">
          <table className="tabla num text-sm">
            <thead>
              <tr>
                <th scope="col">Valor</th>
                <th scope="col" className="text-right">
                  Modelo
                </th>
                <th scope="col" className="text-right">
                  Publicado
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row" className="!static !bg-transparent font-normal normal-case tracking-normal">
                  Precio hoy
                </th>
                <td className="text-right" colSpan={2}>
                  {formatCop(item.currentPrice)}
                </td>
              </tr>
              <tr>
                <th scope="row" className="!static !bg-transparent font-normal normal-case tracking-normal">
                  Precio esperado
                </th>
                <td className="text-right">{formatCop(model)}</td>
                <td className={cx("text-right font-bold", changed && "bg-espiga-50")}>{formatCop(edited)}</td>
              </tr>
              <tr>
                <th scope="row" className="!static !bg-transparent font-normal normal-case tracking-normal">
                  Cambio
                </th>
                <td className="text-right">
                  {formatPct(item.currentPrice ? pctChange(item.currentPrice, model) : item.changePct)}
                </td>
                <td className={cx("text-right font-bold", changed && "bg-espiga-50")}>{formatPct(editedPct)}</td>
              </tr>
              <tr>
                <th scope="row" className="!static !bg-transparent font-normal normal-case tracking-normal">
                  Pico
                </th>
                <td className="text-right" colSpan={2}>
                  {formatCop(item.peakPrice)} {item.peakDate ? `· ${fmtDayMonth(item.peakDate)}` : ""}
                </td>
              </tr>
              <tr>
                <th scope="row" className="!static !bg-transparent font-normal normal-case tracking-normal">
                  Rango
                </th>
                <td className="text-right" colSpan={2}>
                  {formatCop(item.lowerBound)} – {formatCop(item.upperBound)}
                </td>
              </tr>
            </tbody>
          </table>
          <ConfidenceMeter value={item.confidence} />

          <fieldset
            disabled={!editable}
            className="space-y-3 rounded-2xl border border-dashed border-linea p-4 disabled:opacity-70"
          >
            <legend className="px-1 text-sm font-bold">{editable ? "Editar" : "Valores publicados"}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor={`${pid}-price`} className="etiqueta">
                  Precio esperado
                </label>
                <div className="relative">
                  <span aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-tinta-2">
                    $
                  </span>
                  <input
                    id={`${pid}-price`}
                    inputMode="numeric"
                    className={cx("campo num pl-7 font-bold", changed && "border-espiga bg-espiga-50")}
                    value={draft.predictedPrice}
                    onChange={(e) => {
                      const n = parseCop(e.target.value);
                      onDraft({ ...draft, predictedPrice: n === null ? "" : fmtThousands(n) });
                    }}
                  />
                </div>
              </div>
              <div>
                <label htmlFor={`${pid}-date`} className="etiqueta">
                  ¿Hacia qué fecha?
                </label>
                <input
                  id={`${pid}-date`}
                  type="date"
                  className="campo"
                  value={draft.expectedDate}
                  onChange={(e) => onDraft({ ...draft, expectedDate: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label htmlFor={`${pid}-note`} className="etiqueta">
                Nota para los tenderos (opcional)
              </label>
              <textarea
                id={`${pid}-note`}
                rows={2}
                maxLength={500}
                className="campo"
                value={draft.adminNote}
                onChange={(e) => onDraft({ ...draft, adminNote: e.target.value })}
              />
            </div>
            {editable && changed && (
              <button
                type="button"
                className="btn btn-suave btn-sm"
                onClick={() => onDraft({ ...draft, predictedPrice: fmtThousands(model) })}
              >
                Volver al valor del modelo
              </button>
            )}
          </fieldset>
        </div>
      </div>
    </article>
  );
}
