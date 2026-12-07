"use client";

import type { ReactNode } from "react";
import { useSession } from "@/lib/session";
import { Paywall } from "../paywall";
import { ErrorState } from "../ui";

export function PanelError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { me } = useSession();
  return <ErrorState error={error} onRetry={onRetry} paywall={<Paywall subscription={me.subscription} />} />;
}

export function PageTitle({ title, kicker, children }: { title: string; kicker?: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        {kicker && <p className="sello text-espiga-900">{kicker}</p>}
        <h1 className="mt-1 text-[2rem] leading-tight sm:text-4xl">{title}</h1>
      </div>
      {children}
    </div>
  );
}
