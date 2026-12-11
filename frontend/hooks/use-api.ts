"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, get } from "@/lib/api";

const message = (e: unknown) => (e instanceof ApiError ? e.message : "Unexpected error");

/** Fetch JSON from the backend with loading/error state, manual reload and optional polling. */
export function useApi<T>(path: string | null, opts: { pollMs?: number | ((data: T | null) => number | null) } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedPath, setLoadedPath] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);
  const dataRef = useRef<T | null>(null);
  const pollRef = useRef(opts.pollMs);
  useEffect(() => {
    pollRef.current = opts.pollMs;
  });

  // Initial load and every path change. Responses for a superseded path are ignored.
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    get<T>(path).then(
      (d) => {
        if (cancelled) return;
        dataRef.current = d;
        setData(d);
        setError(null);
        setLoadedPath(path);
      },
      (e) => {
        if (cancelled) return;
        setError(message(e));
        setLoadedPath(path);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [path]);

  /** Re-fetch the current path (used by buttons and polling). */
  const reload = useCallback(
    async (silent = false) => {
      if (!path) return;
      if (!silent) setReloading(true);
      try {
        const d = await get<T>(path);
        dataRef.current = d;
        setData(d);
        setError(null);
      } catch (e) {
        setError(message(e));
      } finally {
        setReloading(false);
      }
    },
    [path],
  );

  useEffect(() => {
    if (!path || pollRef.current === undefined) return;
    let timer: ReturnType<typeof setTimeout>;
    let cancelled = false;
    const tick = () => {
      const p = pollRef.current;
      const ms = typeof p === "function" ? p(dataRef.current) : p;
      if (!ms || cancelled) {
        if (!cancelled) timer = setTimeout(tick, 2000);
        return;
      }
      timer = setTimeout(async () => {
        if (document.visibilityState === "visible") await reload(true);
        if (!cancelled) tick();
      }, ms);
    };
    tick();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [path, reload]);

  const loading = !!path && (loadedPath !== path || reloading);
  return { data, error, loading, reload, setData };
}
