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

/** Carga GET /auth/me una vez para todo el panel o el admin. 401 => /ingresar (lo hace useApi). */
export function useMeQuery() {
  return useApi<MeDTO>("me", api.me);
}

/**
 * La cookie de sesión es la misma para todas las pestañas. Si en otra pestaña se entra con
 * otra cuenta o se sale, esta pestaña vuelve a preguntar quién es:
 * al recibir el aviso de otra pestaña, al volver a la pestaña y cuando la API responde 403.
 */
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

/** Avisa a las demás pestañas que la sesión cambió (ingreso, registro o salida). */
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

/** Cierra sesión y va al inicio. (Se usa directo en onClick, por eso no recibe parámetros.) */
export function logout() {
  return logoutTo("/");
}

/** Cierra sesión y va a `next` (ruta interna). */
export async function logoutTo(next: string) {
  try {
    await api.logout();
  } catch {
    // aunque falle, salimos
  }
  announceSessionChange();
  window.location.assign(next);
}
