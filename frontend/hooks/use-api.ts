"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, get } from "@/services/api";

export function refreshAll() {
  window.dispatchEvent(new CustomEvent("solutionforge:refresh"));
}

export function useApi<T>(path: string | null, pollInterval = 0) {
  const [state, setState] = useState<{
    path: string | null;
    data: T | undefined;
    error: Error | null;
    loading: boolean;
  }>({ path, data: undefined, error: null, loading: Boolean(path) });
  const controller = useRef<AbortController | null>(null);
  const sequence = useRef(0);

  const load = useCallback(async () => {
    controller.current?.abort();
    const current = ++sequence.current;
    if (!path) {
      setState({ path, data: undefined, error: null, loading: false });
      return;
    }
    const abort = new AbortController();
    controller.current = abort;
    setState((previous) =>
      previous.path === path
        ? { ...previous, loading: previous.data === undefined }
        : { path, data: undefined, error: null, loading: true },
    );
    try {
      const data = await get<T>(path, abort.signal);
      if (current === sequence.current) setState({ path, data, error: null, loading: false });
    } catch (error) {
      if (abort.signal.aborted || current !== sequence.current) return;
      setState((previous) => ({
        path,
        data: previous.path === path ? previous.data : undefined,
        error: error instanceof Error ? error : new Error("Unable to load data."),
        loading: false,
      }));
    }
  }, [path]);

  useEffect(() => {
    void load();
    return () => {
      controller.current?.abort();
      sequence.current += 1;
    };
  }, [load]);

  useEffect(() => {
    if (!path) return;
    let timer: number | undefined;
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void load(), 80);
    };
    const mutated = (event: Event) => {
      const changed = (event as CustomEvent<{ path: string }>).detail?.path || "";
      if (changed.startsWith("/knowledge/search")) return;
      if (changed.startsWith("/auth/") && changed !== "/auth/me") return;
      if (changed.startsWith("/notifications") && !path.startsWith("/notifications")) return;
      refresh();
    };
    window.addEventListener("solutionforge:refresh", refresh);
    window.addEventListener("solutionforge:mutated", mutated);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("solutionforge:refresh", refresh);
      window.removeEventListener("solutionforge:mutated", mutated);
    };
  }, [load, path]);

  useEffect(() => {
    if (!path || !pollInterval) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, pollInterval);
    return () => window.clearInterval(timer);
  }, [load, path, pollInterval]);

  const setData = useCallback(
    (data: T) => setState({ path, data, error: null, loading: false }),
    [path],
  );

  const matches = state.path === path;
  return {
    data: matches ? state.data : undefined,
    error: matches ? state.error : null,
    loading: matches ? state.loading : Boolean(path),
    reload: load,
    setData,
  };
}

export function isUnauthorized(error: unknown) {
  return error instanceof ApiError && error.status === 401;
}

export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
