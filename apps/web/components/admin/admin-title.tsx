import type { ReactNode } from "react";

export function AdminTitle({ title, children, kicker }: { title: string; children?: ReactNode; kicker?: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-linea pb-4">
      <div>
        {kicker && <p className="sello text-espiga-900">{kicker}</p>}
        <h1 className="mt-1 text-3xl sm:text-4xl">{title}</h1>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
