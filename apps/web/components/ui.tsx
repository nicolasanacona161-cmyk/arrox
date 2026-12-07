"use client";

import clsx from "clsx";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CircleCheck,
  Info,
  LoaderCircle,
  RefreshCw,
  TriangleAlert,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import {
  DISCLAIMER,
  TREND_THRESHOLD_PCT,
  formatPct,
  type ForecastStatus,
  type PaymentStatus,
  type SubscriptionStatus,
  type Trend,
} from "@arrox/shared";
import { ApiError, errorMessage } from "@/lib/api";

export { clsx as cx };

/* ------------------------------------------------------------------ */
/* Carga, vacío, error                                                  */
/* ------------------------------------------------------------------ */

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={clsx("esqueleto", className)} />;
}

export function Spinner({ className, label = "Cargando" }: { className?: string; label?: string }) {
  return (
    <span role="status" className="inline-flex items-center">
      <LoaderCircle aria-hidden="true" className={clsx("size-5 animate-spin", className)} />
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function LoadingBlock({ rows = 3, label = "Cargando…" }: { rows?: number; label?: string }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-live="polite">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className={clsx("h-24", i === 0 && "h-36")} />
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  children,
  icon,
  action,
}: {
  title: string;
  children?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="tarjeta flex flex-col items-center gap-3 px-6 py-10 text-center">
      <div className="grid size-14 place-items-center rounded-full bg-papel-2 text-arrozal">
        {icon ?? <GranoIcon className="size-7" />}
      </div>
      <h3 className="text-xl">{title}</h3>
      {children && <div className="max-w-md text-tinta-2">{children}</div>}
      {action}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  paywall,
}: {
  error: unknown;
  onRetry?: () => void;
  /** Qué mostrar si el error es 402 (sin suscripción). */
  paywall?: ReactNode;
}) {
  if (error instanceof ApiError && error.isPaymentRequired && paywall) return <>{paywall}</>;
  return (
    <div role="alert" className="tarjeta flex flex-col items-start gap-3 border-sube/40 bg-sube-50/60 p-5">
      <div className="flex items-center gap-2 font-bold text-sube-2">
        <TriangleAlert aria-hidden="true" className="size-5" />
        No pudimos cargar esta información
      </div>
      <p className="text-tinta-2">{errorMessage(error)}</p>
      {onRetry && (
        <button type="button" className="btn btn-suave btn-sm" onClick={onRetry}>
          <RefreshCw aria-hidden="true" className="size-4" /> Intentar de nuevo
        </button>
      )}
    </div>
  );
}

export function Notice({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: "info" | "exito" | "alerta" | "error";
  title?: string;
  children?: ReactNode;
  className?: string;
}) {
  const Icon = tone === "exito" ? CircleCheck : tone === "info" ? Info : TriangleAlert;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={clsx(
        "flex gap-3 rounded-2xl border p-4 text-[0.98rem]",
        tone === "info" && "border-arrozal/25 bg-arrozal-50 text-arrozal-900",
        tone === "exito" && "border-baja/30 bg-baja-50 text-arrozal-900",
        tone === "alerta" && "border-alerta/30 bg-alerta-50 text-tinta",
        tone === "error" && "border-sube/30 bg-sube-50 text-sube-2",
        className,
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0">
        {title && <p className="font-bold">{title}</p>}
        {children && <div className={clsx(title && "mt-0.5")}>{children}</div>}
      </div>
    </div>
  );
}

export function Disclaimer({ className }: { className?: string }) {
  return (
    <p className={clsx("flex gap-2 text-sm text-tinta-2", className)}>
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{DISCLAIMER}</span>
    </p>
  );
}

/* ------------------------------------------------------------------ */
/* Formularios                                                          */
/* ------------------------------------------------------------------ */

export function Field({
  label,
  error,
  hint,
  children,
  id,
}: {
  label: string;
  error?: string;
  hint?: string;
  id: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="etiqueta">
        {label}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1 text-sm text-tinta-2">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm font-bold text-sube">
          {error}
        </p>
      )}
    </div>
  );
}

export function SubmitButton({
  loading,
  children,
  className,
  disabled,
}: {
  loading?: boolean;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button type="submit" className={clsx("btn btn-primario", className)} disabled={loading || disabled}>
      {loading && <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />}
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Tendencias y variaciones                                             */
/* ------------------------------------------------------------------ */

export function trendOf(pct: number | null | undefined): Trend {
  if (pct === null || pct === undefined) return "STABLE";
  if (pct >= TREND_THRESHOLD_PCT) return "UP";
  if (pct <= -TREND_THRESHOLD_PCT) return "DOWN";
  return "STABLE";
}

export const TREND_TEXT: Record<Trend, string> = { UP: "Sube", DOWN: "Baja", STABLE: "Estable" };

/** Píldora de variación: sube = rojo, baja = verde, estable = gris cálido. */
export function ChangePill({
  pct,
  label,
  size = "md",
}: {
  pct: number | null | undefined;
  label?: string;
  size?: "sm" | "md";
}) {
  if (pct === null || pct === undefined) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-papel-2 px-2.5 py-1 text-sm text-tinta-2">
        {label && <span>{label}</span>} sin dato
      </span>
    );
  }
  const up = pct > 0.05;
  const down = pct < -0.05;
  const Icon = up ? ArrowUpRight : down ? ArrowDownRight : ArrowRight;
  return (
    <span
      className={clsx(
        "num inline-flex items-center gap-1 rounded-full font-bold",
        size === "sm" ? "px-2 py-0.5 text-sm" : "px-2.5 py-1 text-[0.95rem]",
        up && "bg-sube-50 text-sube",
        down && "bg-baja-50 text-baja",
        !up && !down && "bg-papel-2 text-tinta-2",
      )}
    >
      <Icon aria-hidden="true" className={size === "sm" ? "size-3.5" : "size-4"} strokeWidth={2.75} />
      {label && <span className="font-normal text-tinta-2">{label}</span>}
      <span>
        {formatPct(pct)}
        <span className="sr-only">{up ? " (sube)" : down ? " (baja)" : " (estable)"}</span>
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Estados                                                              */
/* ------------------------------------------------------------------ */

const SUB_LABEL: Record<SubscriptionStatus, string> = {
  TRIALING: "En prueba",
  ACTIVE: "Activa",
  PAST_DUE: "Pago pendiente",
  CANCELED: "Cancelada",
  EXPIRED: "Vencida",
};
const SUB_TONE: Record<SubscriptionStatus, string> = {
  TRIALING: "bg-espiga-50 text-espiga-900 border-espiga/40",
  ACTIVE: "bg-baja-50 text-baja border-baja/30",
  PAST_DUE: "bg-alerta-50 text-alerta border-alerta/30",
  CANCELED: "bg-papel-2 text-tinta-2 border-linea",
  EXPIRED: "bg-sube-50 text-sube border-sube/30",
};
export function SubscriptionBadge({ status }: { status: SubscriptionStatus | null | undefined }) {
  if (!status) return <Badge className="border-linea bg-papel-2 text-tinta-2">Sin suscripción</Badge>;
  return <Badge className={SUB_TONE[status]}>{SUB_LABEL[status]}</Badge>;
}
export { SUB_LABEL };

const FC_LABEL: Record<ForecastStatus, string> = {
  DRAFT: "Borrador",
  APPROVED: "Aprobada",
  PUBLISHED: "Publicada",
  REJECTED: "Rechazada",
  ARCHIVED: "Archivada",
};
const FC_TONE: Record<ForecastStatus, string> = {
  DRAFT: "bg-papel-2 text-tinta-2 border-linea",
  APPROVED: "bg-espiga-50 text-espiga-900 border-espiga/40",
  PUBLISHED: "bg-baja-50 text-baja border-baja/30",
  REJECTED: "bg-sube-50 text-sube border-sube/30",
  ARCHIVED: "bg-papel-2 text-tinta-3 border-linea",
};
export function ForecastBadge({ status }: { status: ForecastStatus }) {
  return <Badge className={FC_TONE[status]}>{FC_LABEL[status]}</Badge>;
}
export { FC_LABEL };

const PAY_LABEL: Record<PaymentStatus, string> = {
  PENDING: "Pendiente",
  APPROVED: "Aprobado",
  DECLINED: "Rechazado",
  VOIDED: "Anulado",
  ERROR: "Error",
};
const PAY_TONE: Record<PaymentStatus, string> = {
  PENDING: "bg-alerta-50 text-alerta border-alerta/30",
  APPROVED: "bg-baja-50 text-baja border-baja/30",
  DECLINED: "bg-sube-50 text-sube border-sube/30",
  VOIDED: "bg-papel-2 text-tinta-2 border-linea",
  ERROR: "bg-sube-50 text-sube border-sube/30",
};
export function PaymentBadge({ status }: { status: PaymentStatus }) {
  return <Badge className={PAY_TONE[status]}>{PAY_LABEL[status]}</Badge>;
}
export { PAY_LABEL };

export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-sm font-bold",
        className,
      )}
    >
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Diálogo modal accesible (usa <dialog> nativo)                        */
/* ------------------------------------------------------------------ */

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={clsx(
        "m-auto w-[calc(100%-1.5rem)] rounded-3xl border border-linea bg-crudo p-0 text-tinta shadow-[var(--shadow-hondo)] backdrop:bg-arrozal-900/55 backdrop:backdrop-blur-[2px]",
        wide ? "max-w-2xl" : "max-w-md",
      )}
    >
      {open && (
        <div className="p-5 sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 id={titleId} className="text-2xl">
              {title}
            </h2>
            <button type="button" onClick={onClose} className="btn btn-suave btn-sm -mr-2 -mt-1 !px-2.5" aria-label="Cerrar">
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Marca                                                                */
/* ------------------------------------------------------------------ */

/** Grano de arroz estilizado. */
export function GranoIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none">
      <path
        d="M12 2.5c3.6 3 5.2 6.6 5.2 10.1 0 4.3-2.4 8-5.2 8.9-2.8-.9-5.2-4.6-5.2-8.9 0-3.5 1.6-7.1 5.2-10.1Z"
        fill="currentColor"
        opacity=".18"
      />
      <path
        d="M12 2.5c3.6 3 5.2 6.6 5.2 10.1 0 4.3-2.4 8-5.2 8.9-2.8-.9-5.2-4.6-5.2-8.9 0-3.5 1.6-7.1 5.2-10.1Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path d="M12 6.5v13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity=".6" />
    </svg>
  );
}

/** Logotipo: espiga dorada sobre sello verde + palabra Arrox. */
export function Logo({ className, inverted }: { className?: string; inverted?: boolean }) {
  return (
    <span className={clsx("inline-flex items-center gap-2", className)}>
      <svg viewBox="0 0 40 40" aria-hidden="true" className="size-9 shrink-0">
        <rect width="40" height="40" rx="12" fill={inverted ? "#f7eac6" : "#1d4a2c"} />
        <g fill={inverted ? "#1d4a2c" : "#e5bf62"}>
          <path d="M20 7c1.9 1.6 2.7 3.5 2.7 5.3 0 2.2-1.2 4.1-2.7 4.6-1.5-.5-2.7-2.4-2.7-4.6C17.3 10.5 18.1 8.6 20 7Z" />
          <path d="M13.2 14.2c2.4.2 4.1 1.3 5 2.8 1.1 1.9 1 4.1-.1 5.1-1.5-.4-3.2-1.8-4.3-3.7-.9-1.5-1.1-3-.6-4.2Z" />
          <path d="M26.8 14.2c-2.4.2-4.1 1.3-5 2.8-1.1 1.9-1 4.1.1 5.1 1.5-.4 3.2-1.8 4.3-3.7.9-1.5 1.1-3 .6-4.2Z" />
          <path d="M13.6 21.8c2.3.6 3.8 2 4.4 3.7.7 2 .2 4.1-1.1 4.9-1.4-.7-2.8-2.4-3.4-4.4-.5-1.6-.4-3.1.1-4.2Z" />
          <path d="M26.4 21.8c-2.3.6-3.8 2-4.4 3.7-.7 2-.2 4.1 1.1 4.9 1.4-.7 2.8-2.4 3.4-4.4.5-1.6.4-3.1-.1-4.2Z" />
        </g>
        <path d="M20 16v18" stroke={inverted ? "#1d4a2c" : "#e5bf62"} strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      <span
        className={clsx(
          "font-display text-[1.7rem] leading-none tracking-tight",
          inverted ? "text-crudo" : "text-arrozal",
        )}
      >
        Arrox
      </span>
    </span>
  );
}
