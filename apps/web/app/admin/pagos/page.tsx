"use client";

import { useCallback, useState } from "react";
import { PAYMENT_STATUSES, formatCop, type PaymentStatus } from "@arrox/shared";
import { AdminTitle } from "@/components/admin/admin-title";
import { Pagination, SearchBox } from "@/components/admin/list-controls";
import { EmptyState, ErrorState, LoadingBlock, PAY_LABEL, PaymentBadge, cx } from "@/components/ui";
import { api } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { useApi } from "@/lib/use-api";

export default function AdminPagos() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<PaymentStatus | "">("");
  const q = useApi(`admin-payments:${page}:${search}:${status}`, () =>
    api.admin.payments({ page, pageSize: 25, q: search || undefined, status: status || undefined }),
  );
  const onSearch = useCallback((v: string) => {
    setSearch(v);
    setPage(1);
  }, []);

  return (
    <>
      <AdminTitle kicker="Wompi" title="Pagos">
        <SearchBox value={search} onChange={onSearch} placeholder="Buscar por referencia o correo" />
      </AdminTitle>
      <div role="group" aria-label="Filtrar por estado" className="mb-5 flex flex-wrap gap-2">
        {(["", ...PAYMENT_STATUSES] as const).map((s) => (
          <button
            key={s || "all"}
            type="button"
            aria-pressed={status === s}
            onClick={() => {
              setStatus(s);
              setPage(1);
            }}
            className={cx("btn btn-sm", status === s ? "btn-primario" : "btn-suave")}
          >
            {s ? PAY_LABEL[s] : "Todos"}
          </button>
        ))}
      </div>
      {q.loading && !q.data ? (
        <LoadingBlock rows={3} />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.reload} />
      ) : !q.data?.items.length ? (
        <EmptyState title="Sin pagos">No hay pagos con estos filtros.</EmptyState>
      ) : (
        <>
          <div className="tarjeta overflow-x-auto">
            <table className="tabla">
              <thead>
                <tr>
                  <th scope="col">Fecha</th>
                  <th scope="col">Cliente</th>
                  <th scope="col">Referencia</th>
                  <th scope="col">Medio</th>
                  <th scope="col" className="text-right">
                    Valor
                  </th>
                  <th scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {q.data.items.map((p) => (
                  <tr key={p.id}>
                    <td className="whitespace-nowrap text-sm">{fmtDateTime(p.createdAt)}</td>
                    <td className="text-sm">
                      {p.user ? (
                        <>
                          <p className="font-bold">{p.user.businessName}</p>
                          <p className="break-all text-tinta-2">{p.user.email}</p>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="num text-sm">
                      {p.reference}
                      {p.wompiTransactionId && (
                        <span className="block text-xs text-tinta-3">Wompi {p.wompiTransactionId}</span>
                      )}
                    </td>
                    <td className="text-sm">{p.method ?? "—"}</td>
                    <td className="num text-right font-bold">{formatCop(p.amountCop)}</td>
                    <td>
                      <PaymentBadge status={p.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPage={setPage} />
        </>
      )}
    </>
  );
}
