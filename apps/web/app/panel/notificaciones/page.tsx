"use client";

import { Bell, BellRing, ChartLine, CheckCheck, CreditCard, Info, Tag } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { NotificationDTO } from "@arrox/shared";
import { PageTitle } from "@/components/panel/panel-header";
import { EmptyState, ErrorState, LoadingBlock, Notice, cx } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { fmtRelative } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

const ICON: Record<NotificationDTO["type"], typeof Bell> = {
  FORECAST_PUBLISHED: ChartLine,
  PRICE_UPDATE: Tag,
  PRICE_ALERT: BellRing,
  BILLING: CreditCard,
  SYSTEM: Info,
};

// Solo enlaces internos: el texto de las notificaciones viene de la API.
function internal(link: string | null) {
  return link && link.startsWith("/") && !link.startsWith("//") ? link : null;
}

export default function NotificacionesPage() {
  const { setMe } = useSession();
  const q = useApi("notifications", api.notifications);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unread = q.data?.filter((n) => !n.readAt).length ?? 0;

  function syncCount(list: NotificationDTO[]) {
    const count = list.filter((n) => !n.readAt).length;
    setMe((prev) => ({ ...prev!, unreadNotifications: count }));
  }

  async function markOne(n: NotificationDTO) {
    if (n.readAt) return;
    try {
      await api.readNotification(n.id);
      const now = new Date().toISOString();
      const list = (q.data ?? []).map((x) => (x.id === n.id ? { ...x, readAt: now } : x));
      q.setData(list);
      syncCount(list);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function markAll() {
    setBusy(true);
    setError(null);
    try {
      await api.readAllNotifications();
      const now = new Date().toISOString();
      const list = (q.data ?? []).map((x) => (x.readAt ? x : { ...x, readAt: now }));
      q.setData(list);
      syncCount(list);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageTitle kicker="Avisos" title="Notificaciones">
        <div className="flex flex-wrap gap-2">
          <Link href="/panel/alarmas" className="btn btn-suave btn-sm">
            <BellRing aria-hidden="true" className="size-4" /> Alarmas de precio
          </Link>
          {unread > 0 && (
            <button type="button" onClick={markAll} disabled={busy} className="btn btn-suave btn-sm">
              <CheckCheck aria-hidden="true" className="size-4" /> Marcar todas como leídas
            </button>
          )}
        </div>
      </PageTitle>
      {error && (
        <Notice tone="error" className="mb-4">
          {error}
        </Notice>
      )}
      {q.loading && !q.data ? (
        <LoadingBlock rows={4} />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.reload} />
      ) : !q.data?.length ? (
        <EmptyState title="No tienes avisos" icon={<Bell className="size-7" />}>
          Aquí te avisaremos cuando salga una predicción nueva, cuando suene una de tus alarmas de precio o haya
          novedades con tu suscripción.
        </EmptyState>
      ) : (
        <ul className="space-y-2.5">
          {q.data.map((n) => {
            const Icon = ICON[n.type] ?? Bell;
            const href = internal(n.link);
            const body = (
              <>
                <span
                  className={cx(
                    "grid size-11 shrink-0 place-items-center rounded-2xl",
                    n.readAt
                      ? "bg-papel-2 text-tinta-3"
                      : n.type === "PRICE_ALERT"
                        ? "bg-sube text-white"
                        : "bg-arrozal text-espiga-2",
                  )}
                >
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-start justify-between gap-2">
                    <span className={cx("block", n.readAt ? "font-normal" : "font-bold")}>{n.title}</span>
                    {!n.readAt && (
                      <span className="mt-1.5 size-2.5 shrink-0 rounded-full bg-sube">
                        <span className="sr-only">Sin leer</span>
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-tinta-2">{n.body}</span>
                  <span className="mt-1 block text-sm text-tinta-3">{fmtRelative(n.createdAt)}</span>
                </span>
              </>
            );
            const cls = cx(
              "tarjeta flex w-full gap-3 p-4 text-left transition-colors hover:bg-papel-2/60",
              !n.readAt && "border-arrozal/30 bg-crudo",
            );
            return (
              <li key={n.id}>
                {href ? (
                  <Link href={href} className={cls} onClick={() => void markOne(n)}>
                    {body}
                  </Link>
                ) : (
                  <button
                    type="button"
                    className={cls}
                    onClick={() => void markOne(n)}
                    aria-label={n.readAt ? undefined : `${n.title}. Marcar como leída`}
                  >
                    {body}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
