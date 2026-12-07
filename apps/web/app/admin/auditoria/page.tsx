"use client";

import { useCallback, useState } from "react";
import { AdminTitle } from "@/components/admin/admin-title";
import { Pagination, SearchBox } from "@/components/admin/list-controls";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/ui";
import { api } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { useApi } from "@/lib/use-api";

export default function AdminAuditoria() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const q = useApi(`admin-audit:${page}:${search}`, () =>
    api.admin.audit({ page, pageSize: 30, q: search || undefined }),
  );
  const onSearch = useCallback((v: string) => {
    setSearch(v);
    setPage(1);
  }, []);

  return (
    <>
      <AdminTitle kicker="Seguridad" title="Auditoría">
        <SearchBox value={search} onChange={onSearch} placeholder="Buscar acción o entidad" />
      </AdminTitle>
      {q.loading && !q.data ? (
        <LoadingBlock rows={3} />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.reload} />
      ) : !q.data?.items.length ? (
        <EmptyState title="Sin registros">Aquí aparece cada acción de administración que modifica datos.</EmptyState>
      ) : (
        <>
          <div className="tarjeta overflow-x-auto">
            <table className="tabla">
              <thead>
                <tr>
                  <th scope="col">Fecha</th>
                  <th scope="col">Quién</th>
                  <th scope="col">Acción</th>
                  <th scope="col">Entidad</th>
                  <th scope="col">Datos</th>
                </tr>
              </thead>
              <tbody>
                {q.data.items.map((a) => (
                  <tr key={a.id} className="align-top">
                    <td className="whitespace-nowrap text-sm">{fmtDateTime(a.createdAt)}</td>
                    <td className="text-sm">{a.actor?.name ?? "Sistema"}</td>
                    <td>
                      <code className="rounded bg-papel-2 px-1.5 py-0.5 text-sm font-bold">{a.action}</code>
                    </td>
                    <td className="text-sm">
                      {a.entity}
                      {a.entityId && <span className="num block text-xs text-tinta-3">{a.entityId}</span>}
                    </td>
                    <td className="max-w-md">
                      {a.data !== null && a.data !== undefined ? (
                        <details>
                          <summary className="cursor-pointer text-sm font-bold text-arrozal">Ver</summary>
                          <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-papel-2 p-2 text-xs">
                            {JSON.stringify(a.data, null, 2)}
                          </pre>
                        </details>
                      ) : (
                        <span className="text-tinta-3">—</span>
                      )}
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
