"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, redirectToLogin } from "./api";

export interface Query<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  reload: () => Promise<void>;
  setData: (updater: T | ((prev: T | undefined) => T)) => void;
}

export function useApi<T>(key: string | null, fetcher: () => Promise<T>): Query<T> {
  const [data, setDataState] = useState<T | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState<boolean>(key !== null);
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });
  const seq = useRef(0);

  const run = useCallback(async () => {
    const id = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const result = await fetcherRef.current();
      if (id === seq.current) setDataState(result);
    } catch (err) {
      if (id !== seq.current) return;
      if (err instanceof ApiError && err.isUnauthenticated) {
        redirectToLogin();
        return;
      }
      setError(err);
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (key === null) {
      setLoading(false);
      return;
    }
    fetcherRef.current = fetcher;
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, run]);

  const setData = useCallback((updater: T | ((prev: T | undefined) => T)) => {
    setDataState((prev) => (typeof updater === "function" ? (updater as (p: T | undefined) => T)(prev) : updater));
  }, []);

  return { data, error, loading, reload: run, setData };
}
