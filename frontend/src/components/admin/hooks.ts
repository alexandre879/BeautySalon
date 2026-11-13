"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { api } from "@/lib/admin-api";

type Query = Record<string, string | number | boolean | null | undefined>;

const cache = new Map<string, unknown>();

/** Fetch an admin resource with stale-while-revalidate behaviour. */
export function useResource<T>(path: string | null, query?: Query) {
  const key = path ? `${path}?${JSON.stringify(query ?? {})}` : null;
  const [data, setData] = useState<T | undefined>(() => (key ? (cache.get(key) as T | undefined) : undefined));
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState<boolean>(!!key && !cache.has(key));
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!path || !key) return;
    const ticket = ++latest.current;
    setLoading(!cache.has(key));
    setError(null);
    try {
      const result = await api<T>(path, { query });
      if (ticket !== latest.current) return;
      cache.set(key, result);
      setData(result);
    } catch (err) {
      if (ticket !== latest.current) return;
      setError(err);
    } finally {
      if (ticket === latest.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (key && cache.has(key)) setData(cache.get(key) as T);
    void load();
  }, [key, load]);

  const mutate = useCallback(
    (next: T | ((prev: T | undefined) => T)) => {
      setData((prev) => {
        const value = typeof next === "function" ? (next as (p: T | undefined) => T)(prev) : next;
        if (key) cache.set(key, value);
        return value;
      });
    },
    [key],
  );

  return { data, error, loading, reload: load, mutate };
}

export function invalidate(prefix: string) {
  for (const k of [...cache.keys()]) if (k.startsWith(prefix)) cache.delete(k);
}

export function useDebounced<T>(value: T, delay = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}
