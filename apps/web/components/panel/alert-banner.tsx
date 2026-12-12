"use client";

import { BellRing, X } from "lucide-react";
import Link from "next/link";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

/** Muestra la alarma de precio más reciente que el tendero no ha leído. */
export function AlertBanner() {
  const { me, setMe } = useSession();
  const q = useApi(me.unreadNotifications > 0 ? "notifications" : null, api.notifications);
  const alert = q.data?.find((n) => n.type === "PRICE_ALERT" && !n.readAt);
  if (!alert) return null;

  async function dismiss() {
    const now = new Date().toISOString();
    q.setData((prev) => (prev ?? []).map((n) => (n.id === alert!.id ? { ...n, readAt: now } : n)));
    setMe((prev) => ({ ...prev!, unreadNotifications: Math.max(0, prev!.unreadNotifications - 1) }));
    await api.readNotification(alert!.id).catch(() => undefined);
  }

  const href = alert.link?.startsWith("/") && !alert.link.startsWith("//") ? alert.link : "/panel/notificaciones";

  return (
    <div role="alert" className="mb-6 flex gap-3 rounded-2xl border-2 border-sube/40 bg-sube-50 p-4 text-sube-2 sm:p-5">
      <BellRing aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-bold">{alert.title}</p>
        <p className="mt-1 text-tinta">{alert.body}</p>
        <div className="mt-2 flex flex-wrap gap-x-4">
          <Link href={href} onClick={() => void dismiss()} className="enlace inline-flex min-h-11 items-center">
            Ver detalle
          </Link>
          <Link href="/panel/alarmas" className="enlace inline-flex min-h-11 items-center">
            Ajustar mis alarmas
          </Link>
        </div>
      </div>
      <button
        type="button"
        onClick={() => void dismiss()}
        aria-label="Entendido, ocultar alarma"
        className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-sube/10"
      >
        <X aria-hidden="true" className="size-5" />
      </button>
    </div>
  );
}
