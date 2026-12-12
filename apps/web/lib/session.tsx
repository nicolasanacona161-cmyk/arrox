"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import type { MeDTO } from "@arrox/shared";
import { SESSION_CHECK_EVENT, api } from "./api";
import { useApi, type Query } from "./use-api";

interface SessionValue {
  me: MeDTO;
  refresh: () => Promise<void>;
  setMe: Query<MeDTO>["setData"];
}

const SessionContext = createContext<SessionValue | null>(null);
const CHANNEL = "arrox-session";

export function useMeQuery() {
  return useApi<MeDTO>("me", api.me);
}

// La cookie es compartida entre pestañas: se vuelve a consultar /auth/me al recibir aviso de otra pestaña, al recuperar el foco y ante un 403.
export function useSessionSync(reload: () => Promise<void>) {
  useEffect(() => {
    const check = () => void reload();
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL) : null;
    channel?.addEventListener("message", check);
    window.addEventListener(SESSION_CHECK_EVENT, check);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      channel?.close();
      window.removeEventListener(SESSION_CHECK_EVENT, check);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reload]);
}

export function announceSessionChange() {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage("changed");
  channel.close();
}

export function SessionProvider({ value, children }: { value: SessionValue; children: ReactNode }) {
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession debe usarse dentro de SessionProvider");
  return ctx;
}

export function logout() {
  return logoutTo("/");
}

export async function logoutTo(next: string) {
  try {
    await api.logout();
  } catch {}
  announceSessionChange();
  window.location.assign(next);
}
