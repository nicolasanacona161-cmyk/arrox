"use client";

import {
  ChartLine,
  LayoutDashboard,
  LogOut,
  Package,
  Receipt,
  ScrollText,
  Sprout,
  Store,
  Tag,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ErrorState, Logo, Skeleton, cx } from "@/components/ui";
import { SessionProvider, logout, logoutTo, useMeQuery, useSessionSync } from "@/lib/session";

const NAV = [
  { href: "/admin", label: "Resumen", Icon: LayoutDashboard, exact: true },
  { href: "/admin/precios", label: "Precios", Icon: Tag },
  { href: "/admin/predicciones", label: "Predicciones", Icon: ChartLine },
  { href: "/admin/siembra", label: "Siembra", Icon: Sprout },
  { href: "/admin/usuarios", label: "Usuarios", Icon: Users },
  { href: "/admin/pagos", label: "Pagos", Icon: Receipt },
  { href: "/admin/productos", label: "Productos", Icon: Package },
  { href: "/admin/auditoria", label: "Auditoría", Icon: ScrollText },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const q = useMeQuery();
  const path = usePathname();
  const isAdmin = q.data?.user.role === "ADMIN";
  useSessionSync(q.reload);

  if (q.loading && !q.data) {
    return (
      <div className="flex min-h-dvh" aria-busy="true">
        <span className="sr-only" role="status">
          Cargando administración…
        </span>
        <div className="hidden w-64 border-r border-linea bg-arrozal-900 lg:block" />
        <div className="flex-1 space-y-4 p-8">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-40" />
        </div>
      </div>
    );
  }
  if (!q.data) {
    return (
      <main id="contenido" className="mx-auto max-w-lg px-4 py-16">
        <ErrorState error={q.error} onRetry={q.reload} />
      </main>
    );
  }
  if (!isAdmin) {
    const { user } = q.data;
    return (
      <main id="contenido" className="mx-auto grid min-h-dvh max-w-lg place-items-center px-4 py-16">
        <section className="w-full rounded-3xl border-2 border-espiga/60 bg-crudo p-6 shadow-[var(--shadow-hondo)]">
          <p className="sello text-tinta-2">Sesión de tendero</p>
          <h1 className="mt-2 font-display text-3xl leading-tight">Esta parte es solo para el administrador</h1>
          <p className="mt-3 text-tinta-2">
            Ahora estás dentro como <strong>{user.name}</strong> ({user.email}). Si entraste con esa cuenta en otra
            pestaña, el navegador cambió la sesión en todas.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => logoutTo(`/ingresar?next=${encodeURIComponent(path)}`)}
              className="btn btn-primario"
            >
              Ingresar como administrador
            </button>
            <Link href="/panel" className="btn btn-borde">
              Ir al panel del tendero
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const active = (href: string, exact?: boolean) =>
    exact ? path === href : path === href || path.startsWith(`${href}/`);

  return (
    <SessionProvider value={{ me: q.data, refresh: q.reload, setMe: q.setData }}>
      <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]">
        <aside className="sticky top-0 z-30 bg-arrozal-900 text-crudo lg:flex lg:h-dvh lg:flex-col lg:px-4 lg:py-6">
          <div className="flex items-center justify-between px-4 py-3 lg:block lg:px-2 lg:py-0">
            <Link href="/admin" aria-label="Arrox admin, resumen" className="flex items-center gap-2 rounded-xl">
              <Logo inverted />
              <span className="sello rounded bg-espiga-2 px-1.5 py-1 text-[0.65rem] text-tinta">Admin</span>
            </Link>
            <button
              type="button"
              onClick={logout}
              className="btn btn-sm text-crudo/90 hover:bg-arrozal lg:hidden"
              aria-label="Salir"
            >
              <LogOut aria-hidden="true" className="size-5" />
            </button>
          </div>
          <nav aria-label="Administración" className="overflow-x-auto px-2 pb-2 lg:mt-8 lg:overflow-visible lg:p-0">
            <ul className="flex gap-1 lg:flex-col">
              {NAV.map(({ href, label, Icon, exact }) => {
                const on = active(href, exact);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={on ? "page" : undefined}
                      className={cx(
                        "flex min-h-11 items-center gap-3 whitespace-nowrap rounded-xl px-3 font-bold transition-colors",
                        on ? "bg-espiga-2 text-tinta" : "text-crudo/85 hover:bg-arrozal hover:text-crudo",
                      )}
                    >
                      <Icon aria-hidden="true" className="size-5" />
                      {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="mt-auto hidden space-y-2 lg:block">
            <Link
              href="/panel"
              className="flex min-h-11 items-center gap-3 rounded-xl px-3 font-bold text-crudo/85 hover:bg-arrozal"
            >
              <Store aria-hidden="true" className="size-5" /> Ver como tendero
            </Link>
            <div className="rounded-2xl bg-arrozal/70 p-3">
              <p className="truncate text-sm font-bold">{q.data.user.name}</p>
              <p className="truncate text-xs text-crudo/70">{q.data.user.email}</p>
              <button
                type="button"
                onClick={logout}
                className="btn btn-sm mt-2 w-full bg-arrozal-900 text-crudo hover:bg-arrozal-2"
              >
                <LogOut aria-hidden="true" className="size-4" /> Salir
              </button>
            </div>
          </div>
        </aside>
        <main id="contenido" className="min-w-0 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
          {children}
        </main>
      </div>
    </SessionProvider>
  );
}
