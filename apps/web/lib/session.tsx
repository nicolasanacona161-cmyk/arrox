"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { MeDTO } from "@arrox/shared";
import { api } from "./api";
import { useApi, type Query } from "./use-api";

interface SessionValue {
  me: MeDTO;
  refresh: () => Promise<void>;
  setMe: Query<MeDTO>["setData"];
}

const SessionContext = createContext<SessionValue | null>(null);

/** Carga GET /auth/me una vez para todo el panel o el admin. 401 => /ingresar (lo hace useApi). */
export function useMeQuery() {
  return useApi<MeDTO>("me", api.me);
}

export function SessionProvider({ value, children }: { value: SessionValue; children: ReactNode }) {
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession debe usarse dentro de SessionProvider");
  return ctx;
}

export async function logout() {
  try {
    await api.logout();
  } catch {
    // aunque falle, salimos
  }
  window.location.assign("/");
}
