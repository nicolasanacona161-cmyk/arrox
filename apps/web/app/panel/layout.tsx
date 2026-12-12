"use client";

import {
  Bell,
  BellRing,
  ChartLine,
  CreditCard,
  History,
  House,
  LogOut,
  Settings2,
  ShieldCheck,
  User,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { MeDTO } from "@arrox/shared";
import { Paywall } from "@/components/paywall";
import { ErrorState, Logo, Skeleton, cx } from "@/components/ui";
import { pluralDias } from "@/lib/format";
import { SessionProvider, logout, useMeQuery, useSessionSync } from "@/lib/session";

const NAV = [
  { href: "/panel", label: "Inicio", Icon: House, exact: true },
  { href: "/panel/predicciones", label: "Predicciones", Icon: ChartLine },
  { href: "/panel/historial", label: "Historial", Icon: History },
  { href: "/panel/suscripcion", label: "Suscripción", Icon: CreditCard },
  { href: "/panel/perfil", label: "Perfil", Icon: User },
];

const NEEDS_ACCESS = ["/panel/predicciones", "/panel/historial"];
function needsAccess(path: string) {
  return path === "/panel" || NEEDS_ACCESS.some((p) => path === p || path.startsWith(`${p}/`));
}

function isActive(path: string, href: string, exact?: boolean) {
  return exact ? path === href : path === href || path.startsWith(`${href}/`);
}

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  const q = useMeQuery();
  useSessionSync(q.reload);
  const path = usePathname();

  if (q.loading && !q.data) return <ShellSkeleton />;
  if (!q.data) {
    return (
      <main id="contenido" className="mx-auto max-w-lg px-4 py-16">
        <ErrorState error={q.error} onRetry={q.reload} />
      </main>
    );
  }

  const me = q.data;
  const sub = me.subscription;
  const isAdmin = me.user.role === "ADMIN";
  const blocked = !isAdmin && !sub?.hasAccess && needsAccess(path);

  return (
    <SessionProvider value={{ me, refresh: q.reload, setMe: q.setData }}>
      <div className="min-h-dvh lg:grid lg:grid-cols-[17rem_1fr]">
        <aside className="sticky top-0 hidden h-dvh flex-col border-r border-linea bg-papel-2/70 px-4 py-6 lg:flex">
          <Link href="/panel" aria-label="Arrox, inicio del panel" className="w-fit rounded-xl px-2">
            <Logo />
          </Link>
          <nav aria-label="Panel" className="mt-8 flex flex-col gap-1">
            {NAV.map(({ href, label, Icon, exact }) => {
              const active = isActive(path, href, exact);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "flex min-h-12 items-center gap-3 rounded-xl px-3 font-bold transition-colors",
                    active ? "bg-arrozal text-crudo" : "text-tinta-2 hover:bg-papel-3/60 hover:text-tinta",
                  )}
                >
                  <Icon aria-hidden="true" className="size-5" />
                  {label}
                </Link>
              );
            })}
            <BellLink me={me} variant="side" active={path.startsWith("/panel/notificaciones")} />
            <Link
              href="/panel/alarmas"
              aria-current={path.startsWith("/panel/alarmas") ? "page" : undefined}
              className={cx(
                "flex min-h-12 items-center gap-3 rounded-xl px-3 font-bold transition-colors",
                path.startsWith("/panel/alarmas")
                  ? "bg-arrozal text-crudo"
                  : "text-tinta-2 hover:bg-papel-3/60 hover:text-tinta",
              )}
            >
              <BellRing aria-hidden="true" className="size-5" />
              Alarmas de precio
            </Link>
            {isAdmin && (
              <Link
                href="/admin"
                className="mt-2 flex min-h-12 items-center gap-3 rounded-xl border border-dashed border-arrozal/40 px-3 font-bold text-arrozal hover:bg-arrozal-50"
              >
                <ShieldCheck aria-hidden="true" className="size-5" /> Ir al admin
              </Link>
            )}
          </nav>
          <div className="mt-auto rounded-2xl border border-linea bg-crudo p-4">
            <p className="truncate font-bold">{me.user.businessName}</p>
            <p className="truncate text-sm text-tinta-2">{me.user.name}</p>
            <button type="button" onClick={logout} className="btn btn-suave btn-sm mt-3 w-full">
              <LogOut aria-hidden="true" className="size-4" /> Salir
            </button>
          </div>
        </aside>

        <div className="flex min-w-0 flex-col">
          <header className="sticky top-0 z-30 flex items-center justify-between border-b border-linea/70 bg-papel/90 px-4 py-2.5 backdrop-blur lg:hidden">
            <Link href="/panel" aria-label="Arrox, inicio del panel" className="rounded-xl">
              <Logo />
            </Link>
            <div className="flex items-center gap-1">
              {isAdmin && (
                <Link
                  href="/admin"
                  aria-label="Ir al admin"
                  className="grid size-11 place-items-center rounded-full text-arrozal hover:bg-papel-2"
                >
                  <Settings2 aria-hidden="true" className="size-6" />
                </Link>
              )}
              <BellLink me={me} variant="top" active={path.startsWith("/panel/notificaciones")} />
            </div>
          </header>

          <StatusBanner me={me} />

          <main id="contenido" className="mx-auto w-full max-w-5xl flex-1 px-4 pb-28 pt-5 sm:px-6 lg:pb-12 lg:pt-8">
            {blocked ? <Paywall subscription={sub} /> : children}
          </main>
        </div>
      </div>

      <nav
        aria-label="Panel"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-linea bg-crudo/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {NAV.map(({ href, label, Icon, exact }) => {
            const active = isActive(path, href, exact);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "flex min-h-16 flex-col items-center justify-center gap-0.5 text-[0.72rem] font-bold",
                    active ? "text-arrozal" : "text-tinta-3",
                  )}
                >
                  <span
                    className={cx(
                      "grid h-8 w-14 place-items-center rounded-full transition-colors",
                      active && "bg-arrozal-50",
                    )}
                  >
                    <Icon aria-hidden="true" className="size-[1.35rem]" strokeWidth={active ? 2.5 : 2} />
                  </span>
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </SessionProvider>
  );
}

function BellLink({ me, variant, active }: { me: MeDTO; variant: "top" | "side"; active: boolean }) {
  const n = me.unreadNotifications;
  const label = n > 0 ? `Avisos, ${n} sin leer` : "Avisos";
  if (variant === "top") {
    return (
      <Link
        href="/panel/notificaciones"
        aria-label={label}
        aria-current={active ? "page" : undefined}
        className="relative grid size-11 place-items-center rounded-full text-tinta hover:bg-papel-2"
      >
        <Bell aria-hidden="true" className="size-6" />
        {n > 0 && (
          <span className="num absolute right-0.5 top-0.5 grid min-w-5 place-items-center rounded-full bg-sube px-1 text-[0.7rem] font-bold leading-5 text-white">
            {n > 99 ? "99+" : n}
          </span>
        )}
      </Link>
    );
  }
  return (
    <Link
      href="/panel/notificaciones"
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex min-h-12 items-center gap-3 rounded-xl px-3 font-bold transition-colors",
        active ? "bg-arrozal text-crudo" : "text-tinta-2 hover:bg-papel-3/60 hover:text-tinta",
      )}
    >
      <Bell aria-hidden="true" className="size-5" />
      Avisos
      {n > 0 && (
        <span
          className="num ml-auto rounded-full bg-sube px-2 text-sm leading-6 text-white"
          aria-label={`${n} sin leer`}
        >
          {n > 99 ? "99+" : n}
        </span>
      )}
    </Link>
  );
}

function StatusBanner({ me }: { me: MeDTO }) {
  const sub = me.subscription;
  if (!sub || me.user.role === "ADMIN") return null;

  if (sub.status === "TRIALING") {
    const urgent = sub.daysLeft <= 2;
    return (
      <div
        className={cx(
          "border-b px-4 py-2.5 text-[0.95rem]",
          urgent ? "border-alerta/30 bg-alerta-50" : "border-espiga/30 bg-espiga-50",
        )}
      >
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p>
            <strong>
              {sub.daysLeft > 0
                ? `Te quedan ${pluralDias(sub.daysLeft)} de prueba gratis.`
                : "Tu prueba gratis termina hoy."}
            </strong>{" "}
            {sub.paymentMethod ? "Tu pago automático ya está listo." : "Activa tu plan para no perder el acceso."}
          </p>
          {!sub.paymentMethod && (
            <Link href="/panel/suscripcion" className="enlace py-2">
              Activar plan
            </Link>
          )}
        </div>
      </div>
    );
  }
  if (sub.status === "PAST_DUE") {
    return (
      <div role="alert" className="border-b border-sube/30 bg-sube-50 px-4 py-2.5 text-[0.95rem] text-sube-2">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p>
            <strong>No pudimos cobrar tu mes.</strong> Paga pronto para no perder el acceso.
          </p>
          <Link href="/panel/suscripcion" className="enlace py-2">
            Pagar ahora
          </Link>
        </div>
      </div>
    );
  }
  if (sub.status === "ACTIVE" && sub.cancelAtPeriodEnd) {
    return (
      <div className="border-b border-linea bg-papel-2 px-4 py-2.5 text-[0.95rem]">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p>Cancelaste tu plan: tienes acceso {pluralDias(sub.daysLeft)} más.</p>
          <Link href="/panel/suscripcion" className="enlace py-2">
            Reanudar
          </Link>
        </div>
      </div>
    );
  }
  return null;
}

function ShellSkeleton() {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[17rem_1fr]" aria-busy="true">
      <span className="sr-only" role="status">
        Cargando tu panel…
      </span>
      <aside className="hidden border-r border-linea bg-papel-2/70 p-6 lg:block">
        <Skeleton className="h-9 w-32" />
        <div className="mt-8 space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-11" />
          ))}
        </div>
      </aside>
      <div className="mx-auto w-full max-w-5xl space-y-4 px-4 pt-6 sm:px-6">
        <Skeleton className="h-10 w-40 lg:hidden" />
        <Skeleton className="h-56" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      </div>
    </div>
  );
}
