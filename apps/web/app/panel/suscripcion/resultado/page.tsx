"use client";

import { CircleCheck, CircleX, Hourglass } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { formatCop, type PaymentDTO } from "@arrox/shared";
import { ErrorState, LoadingBlock, Notice } from "@/components/ui";
import { ApiError, api, lastCheckoutRef, redirectToLogin } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { useSession } from "@/lib/session";

const POLL_MS = 3000;
const MAX_POLLS = 60; // ~3 minutos

export default function ResultadoPage() {
  return (
    <Suspense fallback={<LoadingBlock rows={1} />}>
      <Resultado />
    </Suspense>
  );
}

function Resultado() {
  const params = useSearchParams();
  // Wompi vuelve con ?id=<transacción>; la API acepta referencia o id de transacción.
  const reference = params.get("reference") || lastCheckoutRef() || params.get("id");
  const { refresh } = useSession();
  const [payment, setPayment] = useState<PaymentDTO | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [polls, setPolls] = useState(0);
  const refreshed = useRef(false);

  useEffect(() => {
    if (!reference) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let count = 0;

    async function tick() {
      try {
        const p = await api.payment(reference!);
        if (cancelled) return;
        setPayment(p);
        setError(null);
        count += 1;
        setPolls(count);
        if (p.status === "PENDING" && count < MAX_POLLS) {
          timer = setTimeout(tick, POLL_MS);
        } else if (p.status === "APPROVED" && !refreshed.current) {
          refreshed.current = true;
          void refresh();
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.isUnauthenticated) return redirectToLogin();
        setError(err);
        count += 1;
        if (count < MAX_POLLS && !(err instanceof ApiError && err.status === 404)) timer = setTimeout(tick, POLL_MS);
      }
    }
    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [reference, refresh]);

  if (!reference) {
    return (
      <Box>
        <Notice tone="alerta" title="No encontramos la referencia del pago">
          Si acabas de pagar, revisa en unos minutos la lista de pagos de tu suscripción.
        </Notice>
        <Actions />
      </Box>
    );
  }

  if (!payment) {
    return (
      <Box>
        {error ? <ErrorState error={error} /> : <Waiting />}
        {error ? <Actions /> : null}
      </Box>
    );
  }

  const st = payment.status;
  return (
    <Box>
      <div aria-live="polite" className="text-center">
        {st === "PENDING" ? (
          <Waiting stalled={polls >= MAX_POLLS} />
        ) : st === "APPROVED" ? (
          <>
            <CircleCheck aria-hidden="true" className="mx-auto size-20 text-baja" />
            <h1 className="mt-4 text-4xl">¡Pago aprobado!</h1>
            <p className="mt-2 text-lg text-tinta-2">Tu plan quedó activo. Ya puedes ver precios y predicciones.</p>
          </>
        ) : (
          <>
            <CircleX aria-hidden="true" className="mx-auto size-20 text-sube" />
            <h1 className="mt-4 text-4xl">{st === "DECLINED" ? "El pago fue rechazado" : "El pago no se completó"}</h1>
            <p className="mt-2 text-lg text-tinta-2">No se hizo ningún cobro. Puedes intentarlo de nuevo con otro medio.</p>
          </>
        )}
      </div>
      <dl className="mt-6 grid grid-cols-2 gap-3 rounded-2xl bg-papel-2 p-4 text-sm">
        <div>
          <dt className="text-tinta-2">Valor</dt>
          <dd className="num font-bold">{formatCop(payment.amountCop)}</dd>
        </div>
        <div>
          <dt className="text-tinta-2">Medio</dt>
          <dd className="font-bold">{payment.method ?? "—"}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-tinta-2">Referencia</dt>
          <dd className="num break-all font-bold">{payment.reference}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-tinta-2">Fecha</dt>
          <dd className="font-bold">{fmtDateTime(payment.createdAt)}</dd>
        </div>
      </dl>
      <Actions approved={st === "APPROVED"} />
    </Box>
  );
}

function Box({ children }: { children: React.ReactNode }) {
  return <div className="tarjeta mx-auto max-w-lg p-6 sm:p-8">{children}</div>;
}

function Waiting({ stalled }: { stalled?: boolean }) {
  return (
    <div className="text-center" role="status">
      <Hourglass aria-hidden="true" className="mx-auto size-16 animate-[brillo_1.6s_ease-in-out_infinite] text-espiga" />
      <h1 className="mt-4 text-3xl">{stalled ? "Tu pago sigue en proceso" : "Estamos confirmando tu pago…"}</h1>
      <p className="mt-2 text-tinta-2">
        {stalled
          ? "Algunos bancos tardan un poco más. Te avisaremos en la campanita cuando se confirme."
          : "No cierres esta página. Puede tardar unos segundos."}
      </p>
    </div>
  );
}

function Actions({ approved }: { approved?: boolean }) {
  return (
    <div className="mt-6 flex flex-col gap-3">
      {approved ? (
        <Link href="/panel" className="btn btn-primario min-h-14 text-lg">
          Ver el precio de hoy
        </Link>
      ) : null}
      <Link href="/panel/suscripcion" className={approved ? "btn btn-suave" : "btn btn-primario"}>
        Volver a mi suscripción
      </Link>
    </div>
  );
}
