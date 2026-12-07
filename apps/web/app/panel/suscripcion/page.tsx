"use client";

import { CalendarDays, CreditCard, Pause, Play, Receipt, Smartphone, Trash } from "lucide-react";
import { useState } from "react";
import { PLAN, formatCop, type SubscriptionDTO } from "@arrox/shared";
import { PageTitle } from "@/components/panel/panel-header";
import {
  EmptyState,
  ErrorState,
  LoadingBlock,
  Modal,
  Notice,
  PaymentBadge,
  Skeleton,
  Spinner,
  SubscriptionBadge,
} from "@/components/ui";
import { api, errorMessage, startCheckout } from "@/lib/api";
import { fmtDate, fmtDateTime, pluralDias } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";
import { CardForm } from "./card-form";

export default function SuscripcionPage() {
  const { setMe } = useSession();
  const sub = useApi("subscription", api.subscription);
  const payments = useApi("payments", api.payments);
  const [busy, setBusy] = useState<null | "checkout" | "cancel" | "resume" | "remove">(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [showCard, setShowCard] = useState(false);

  function apply(s: SubscriptionDTO, msg?: string) {
    sub.setData(s);
    setMe((prev) => ({ ...prev!, subscription: s }));
    if (msg) setSuccess(msg);
  }

  async function run(kind: NonNullable<typeof busy>, fn: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    setSuccess(null);
    try {
      await fn();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const checkout = () => run("checkout", startCheckout);

  const s = sub.data;

  return (
    <>
      <PageTitle kicker="Mi cuenta" title="Suscripción" />
      {error && (
        <Notice tone="error" className="mb-4">
          {error}
        </Notice>
      )}
      {success && (
        <Notice tone="exito" className="mb-4">
          {success}
        </Notice>
      )}

      {sub.loading && !s ? (
        <LoadingBlock rows={3} />
      ) : sub.error ? (
        <ErrorState error={sub.error} onRetry={sub.reload} />
      ) : s ? (
        <div className="space-y-6">
          <section aria-labelledby="estado" className="tarjeta costura relative p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="estado" className="text-2xl">
                {PLAN.name}
              </h2>
              <SubscriptionBadge status={s.status} />
            </div>
            <div className="mt-4 grid gap-5 sm:grid-cols-3">
              <div>
                <p className="text-sm text-tinta-2">Precio</p>
                <p className="num font-display text-3xl">
                  {formatCop(s.priceCop)}
                  <span className="font-sans text-base text-tinta-2"> /mes</span>
                </p>
              </div>
              <div>
                <p className="text-sm text-tinta-2">{s.status === "TRIALING" ? "Prueba gratis" : "Días restantes"}</p>
                <p className="num font-display text-3xl">{s.hasAccess ? pluralDias(s.daysLeft) : "0 días"}</p>
              </div>
              <div>
                <p className="text-sm text-tinta-2">
                  {s.status === "TRIALING"
                    ? "La prueba termina"
                    : s.cancelAtPeriodEnd
                      ? "Acceso hasta"
                      : "Próximo cobro"}
                </p>
                <p className="flex items-center gap-1.5 text-lg font-bold">
                  <CalendarDays aria-hidden="true" className="size-5 text-tinta-3" />
                  {fmtDate(s.status === "TRIALING" ? s.trialEndsAt : s.currentPeriodEnd)}
                </p>
              </div>
            </div>
            {s.cancelAtPeriodEnd && (
              <Notice tone="alerta" className="mt-5">
                Cancelaste el plan. Sigues con acceso hasta el {fmtDate(s.currentPeriodEnd ?? s.trialEndsAt)} y no se
                hará ningún cobro más.
              </Notice>
            )}
            {s.status === "PAST_DUE" && (
              <Notice tone="error" className="mt-5">
                No pudimos cobrar tu último mes. Paga con PSE o Nequi, o inscribe otra tarjeta, para no perder el
                acceso.
              </Notice>
            )}
            {!s.hasAccess && (
              <Notice tone="error" className="mt-5">
                Tu acceso está suspendido. Paga un mes para volver a ver precios y predicciones.
              </Notice>
            )}
            <div className="mt-6 flex flex-wrap gap-3">
              {s.cancelAtPeriodEnd ? (
                <button
                  type="button"
                  className="btn btn-primario"
                  disabled={busy !== null}
                  onClick={() => run("resume", async () => apply(await api.resume(), "¡Listo! Tu plan sigue activo."))}
                >
                  {busy === "resume" ? <Spinner /> : <Play aria-hidden="true" className="size-5" />} Reanudar plan
                </button>
              ) : (
                (s.status === "ACTIVE" || s.status === "TRIALING" || s.status === "PAST_DUE") && (
                  <button
                    type="button"
                    className="btn btn-borde"
                    disabled={busy !== null}
                    onClick={() => setConfirmCancel(true)}
                  >
                    <Pause aria-hidden="true" className="size-5" /> Cancelar plan
                  </button>
                )
              )}
            </div>
          </section>

          <section aria-labelledby="pagar" className="grid gap-4 md:grid-cols-2">
            <h2 id="pagar" className="sr-only">
              Formas de pago
            </h2>
            <div id="tarjeta" className="tarjeta scroll-mt-24 p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="grid size-11 place-items-center rounded-2xl bg-arrozal text-espiga-2">
                  <CreditCard aria-hidden="true" className="size-6" />
                </span>
                <h3 className="text-xl">Pago automático con tarjeta</h3>
              </div>
              {s.paymentMethod ? (
                <div className="mt-4 space-y-3">
                  <div className="flex items-center justify-between gap-3 rounded-2xl bg-papel-2 p-4">
                    <div>
                      <p className="num text-lg font-bold">{s.paymentMethod.label}</p>
                      <p className="text-sm text-tinta-2">
                        {s.paymentMethod.status === "AVAILABLE" ? "Activo: cobramos cada mes" : "Inactivo"}
                      </p>
                    </div>
                  </div>
                  {s.paymentMethod.status === "INACTIVE" && (
                    <button type="button" className="btn btn-primario w-full" onClick={() => setShowCard(true)}>
                      Inscribir otra tarjeta
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-suave btn-sm w-full"
                    disabled={busy !== null}
                    onClick={() => setConfirmRemove(true)}
                  >
                    <Trash aria-hidden="true" className="size-4" /> Quitar cobro automático
                  </button>
                  {showCard && (
                    <WompiCardSection
                      onDone={(x) => {
                        apply(x, "Tarjeta inscrita.");
                        setShowCard(false);
                      }}
                    />
                  )}
                </div>
              ) : (
                <div className="mt-3">
                  <p className="mb-4 text-tinta-2">
                    Inscribe tu tarjeta y olvídate de pagar cada mes.
                    {s.status === "TRIALING" ? " No te cobramos nada hasta que termine la prueba." : ""}
                  </p>
                  <WompiCardSection
                    onDone={(x) =>
                      apply(
                        x,
                        x.status === "TRIALING"
                          ? "¡Listo! Tu tarjeta quedó inscrita. El primer cobro será al terminar la prueba."
                          : "¡Listo! Tu tarjeta quedó inscrita y tu plan está activo.",
                      )
                    }
                  />
                </div>
              )}
            </div>

            <div className="tarjeta flex flex-col p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="grid size-11 place-items-center rounded-2xl bg-espiga-2 text-tinta">
                  <Smartphone aria-hidden="true" className="size-6" />
                </span>
                <h3 className="text-xl">Pagar un mes con PSE o Nequi</h3>
              </div>
              <p className="mt-3 text-tinta-2">
                Pagas un mes ({formatCop(s.priceCop)}) en la página segura de Wompi: PSE, Nequi, Bancolombia o tarjeta.
                Se suma a los días que ya tienes.
              </p>
              <button
                type="button"
                onClick={checkout}
                disabled={busy !== null}
                className="btn btn-espiga mt-auto min-h-14 w-full text-lg"
              >
                {busy === "checkout" ? <Spinner /> : null} Pagar {formatCop(s.priceCop)}
              </button>
            </div>
          </section>

          <section aria-labelledby="pagos" className="tarjeta overflow-hidden">
            <div className="flex items-center gap-2 px-5 pt-5">
              <Receipt aria-hidden="true" className="size-5 text-tinta-3" />
              <h2 id="pagos" className="text-xl">
                Mis pagos
              </h2>
            </div>
            <div className="p-4">
              {payments.loading && !payments.data ? (
                <Skeleton className="h-24" />
              ) : payments.error ? (
                <ErrorState error={payments.error} onRetry={payments.reload} />
              ) : !payments.data?.length ? (
                <EmptyState title="Aún no tienes pagos">Cuando pagues un mes aparecerá aquí.</EmptyState>
              ) : (
                <ul className="divide-y divide-linea/70">
                  {payments.data.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div>
                        <p className="num font-bold">{formatCop(p.amountCop)}</p>
                        <p className="text-sm text-tinta-2">
                          {fmtDateTime(p.createdAt)} {p.method ? `· ${p.method}` : ""}
                        </p>
                        <p className="num text-xs text-tinta-3">Ref. {p.reference}</p>
                      </div>
                      <PaymentBadge status={p.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      ) : null}

      <Modal open={confirmCancel} onClose={() => setConfirmCancel(false)} title="¿Cancelar tu plan?">
        <p className="text-tinta-2">
          No te cobraremos más. Sigues viendo precios y predicciones hasta el{" "}
          <strong>{fmtDate(s?.status === "TRIALING" ? s.trialEndsAt : s?.currentPeriodEnd)}</strong>. Puedes reanudar
          cuando quieras.
        </p>
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-suave" onClick={() => setConfirmCancel(false)}>
            Seguir con mi plan
          </button>
          <button
            type="button"
            className="btn btn-peligro"
            disabled={busy !== null}
            onClick={() =>
              run("cancel", async () => {
                apply(await api.cancel(), "Tu plan quedó cancelado. Conservas el acceso hasta el final del periodo.");
                setConfirmCancel(false);
              })
            }
          >
            {busy === "cancel" && <Spinner />} Sí, cancelar
          </button>
        </div>
      </Modal>

      <Modal open={confirmRemove} onClose={() => setConfirmRemove(false)} title="¿Quitar el cobro automático?">
        <p className="text-tinta-2">
          Ya no cobraremos tu tarjeta cada mes. Para seguir con acceso tendrás que pagar manualmente con PSE o Nequi.
        </p>
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-suave" onClick={() => setConfirmRemove(false)}>
            Dejarlo así
          </button>
          <button
            type="button"
            className="btn btn-peligro"
            disabled={busy !== null}
            onClick={() =>
              run("remove", async () => {
                apply(await api.removePaymentSource(), "Quitamos el cobro automático.");
                setConfirmRemove(false);
              })
            }
          >
            {busy === "remove" && <Spinner />} Quitar tarjeta
          </button>
        </div>
      </Modal>
    </>
  );
}

function WompiCardSection({ onDone }: { onDone: (s: SubscriptionDTO) => void }) {
  const cfg = useApi("wompi-config", api.wompiConfig);
  if (cfg.loading && !cfg.data) return <Skeleton className="h-80" />;
  if (cfg.error) return <ErrorState error={cfg.error} onRetry={cfg.reload} />;
  if (!cfg.data) return null;
  return <CardForm config={cfg.data} onDone={onDone} />;
}
