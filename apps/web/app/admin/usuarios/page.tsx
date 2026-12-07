"use client";

import { useCallback, useState } from "react";
import type { AdminUpdateSubscriptionInput, AdminUserDTO } from "@arrox/shared";
import { AdminTitle } from "@/components/admin/admin-title";
import { Pagination, SearchBox } from "@/components/admin/list-controls";
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingBlock,
  Modal,
  Notice,
  Spinner,
  SubscriptionBadge,
} from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { fmtDate, fmtDateTime, pluralDias } from "@/lib/format";
import { useApi } from "@/lib/use-api";

type Action = AdminUpdateSubscriptionInput["action"];

const ACTIONS: Record<Action, { label: string; help: string; needsDays: boolean; danger?: boolean }> = {
  EXTEND_DAYS: { label: "Extender días", help: "Suma días de acceso (cortesía, compensación…).", needsDays: true },
  ACTIVATE_MANUAL: {
    label: "Activar por pago manual",
    help: "Úsalo cuando el tendero pagó por Nequi o transferencia. Activa el plan por los días indicados.",
    needsDays: true,
  },
  CANCEL: {
    label: "Cancelar",
    help: "No se renovará. Conserva el acceso hasta el fin del periodo.",
    needsDays: false,
    danger: true,
  },
  EXPIRE: { label: "Vencer ya", help: "Quita el acceso de inmediato.", needsDays: false, danger: true },
};

export default function AdminUsuarios() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const q = useApi(`admin-users:${page}:${search}`, () =>
    api.admin.users({ page, pageSize: 20, q: search || undefined }),
  );
  const [target, setTarget] = useState<{ user: AdminUserDTO; action: Action } | null>(null);
  const [days, setDays] = useState(30);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "exito" | "error"; text: string } | null>(null);

  const onSearch = useCallback((v: string) => {
    setSearch(v);
    setPage(1);
  }, []);

  function open(user: AdminUserDTO, action: Action) {
    setTarget({ user, action });
    setDays(30);
    setNote("");
  }

  async function submit() {
    if (!target) return;
    setBusy(true);
    setMsg(null);
    try {
      const a = ACTIONS[target.action];
      const updated = await api.admin.updateUserSubscription(target.user.id, {
        action: target.action,
        days: a.needsDays ? days : undefined,
        note: note.trim() || undefined,
      });
      q.setData((prev) => ({ ...prev!, items: prev!.items.map((u) => (u.id === updated.id ? updated : u)) }));
      setMsg({ tone: "exito", text: `${a.label}: listo para ${updated.businessName}.` });
      setTarget(null);
    } catch (err) {
      setMsg({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <AdminTitle kicker="Clientes" title="Usuarios">
        <SearchBox value={search} onChange={onSearch} placeholder="Buscar por nombre, tienda o correo" />
      </AdminTitle>
      {msg && (
        <Notice tone={msg.tone} className="mb-4">
          {msg.text}
        </Notice>
      )}
      {q.loading && !q.data ? (
        <LoadingBlock rows={3} />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.reload} />
      ) : !q.data?.items.length ? (
        <EmptyState title="Sin usuarios">
          {search ? "Nadie coincide con esa búsqueda." : "Aún no hay registros."}
        </EmptyState>
      ) : (
        <>
          <div className="tarjeta overflow-x-auto">
            <table className="tabla">
              <thead>
                <tr>
                  <th scope="col">Tienda / persona</th>
                  <th scope="col">Contacto</th>
                  <th scope="col">Suscripción</th>
                  <th scope="col">Último ingreso</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {q.data.items.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <p className="font-bold">{u.businessName}</p>
                      <p className="text-sm text-tinta-2">
                        {u.name} · {u.city}
                      </p>
                      {u.role === "ADMIN" && <Badge className="mt-1 border-arrozal bg-arrozal text-crudo">Admin</Badge>}
                    </td>
                    <td className="text-sm">
                      <p className="break-all">{u.email}</p>
                      <p className="num text-tinta-2">{u.phone}</p>
                      {u.whatsappOptIn && <p className="text-xs text-baja">Acepta WhatsApp</p>}
                    </td>
                    <td>
                      <SubscriptionBadge status={u.subscription?.status} />
                      {u.subscription && (
                        <p className="mt-1 text-sm text-tinta-2">
                          {u.subscription.hasAccess ? `${pluralDias(u.subscription.daysLeft)} restantes` : "Sin acceso"}
                          {u.subscription.paymentMethod ? ` · ${u.subscription.paymentMethod.label}` : ""}
                          {u.subscription.cancelAtPeriodEnd ? " · cancela al final" : ""}
                        </p>
                      )}
                      <p className="text-xs text-tinta-3">Desde {fmtDate(u.createdAt)}</p>
                    </td>
                    <td className="text-sm">{u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : "—"}</td>
                    <td>
                      <label htmlFor={`act-${u.id}`} className="sr-only">
                        Acción para {u.businessName}
                      </label>
                      <select
                        id={`act-${u.id}`}
                        className="campo min-h-11 w-48 py-2 text-sm"
                        value=""
                        onChange={(e) => e.target.value && open(u, e.target.value as Action)}
                      >
                        <option value="">Elegir acción…</option>
                        {(Object.keys(ACTIONS) as Action[]).map((a) => (
                          <option key={a} value={a}>
                            {ACTIONS[a].label}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPage={setPage} />
        </>
      )}

      <Modal
        open={!!target}
        onClose={() => !busy && setTarget(null)}
        title={target ? ACTIONS[target.action].label : ""}
      >
        {target && (
          <div className="space-y-4">
            <p className="text-tinta-2">
              <strong className="text-tinta">{target.user.businessName}</strong> ({target.user.email}).{" "}
              {ACTIONS[target.action].help}
            </p>
            {ACTIONS[target.action].needsDays && (
              <div>
                <label htmlFor="days" className="etiqueta">
                  Días
                </label>
                <input
                  id="days"
                  type="number"
                  min={1}
                  max={365}
                  className="campo num w-40"
                  value={days}
                  onChange={(e) => setDays(Math.max(1, Math.min(365, Number(e.target.value) || 1)))}
                />
              </div>
            )}
            <div>
              <label htmlFor="note" className="etiqueta">
                Nota (queda en la auditoría)
              </label>
              <input
                id="note"
                className="campo"
                maxLength={300}
                placeholder={target.action === "ACTIVATE_MANUAL" ? "Ej: Nequi ref. 123456, 7 dic" : ""}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
            <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
              <button type="button" className="btn btn-suave" disabled={busy} onClick={() => setTarget(null)}>
                Cancelar
              </button>
              <button
                type="button"
                className={ACTIONS[target.action].danger ? "btn btn-peligro" : "btn btn-primario"}
                disabled={busy}
                onClick={submit}
              >
                {busy && <Spinner />} Confirmar
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
