"use client";

import { ApiError } from "./public-api";

/**
 * Admin API client.
 * - The short-lived access token lives only in memory (never in localStorage).
 * - The refresh token is an httpOnly cookie scoped to /api/auth/, rotated on use.
 * - The acting salon is sent as X-Tenant; the backend re-checks membership on
 *   every request, so this header is a selector, never an authorization.
 */

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onAuthLost: (() => void) | null = null;

const TENANT_KEY = "bs_admin_tenant";

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function setAuthLostHandler(fn: (() => void) | null) {
  onAuthLost = fn;
}

export function getSelectedTenant(): string | null {
  try {
    return localStorage.getItem(TENANT_KEY);
  } catch {
    return null;
  }
}

export function setSelectedTenant(slug: string | null) {
  try {
    if (slug) localStorage.setItem(TENANT_KEY, slug);
    else localStorage.removeItem(TENANT_KEY);
  } catch {
    /* storage unavailable */
  }
}

async function parse(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { detail: text.slice(0, 200) };
  }
}

export async function refreshSession(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const res = await fetch("/api/auth/refresh/", {
        method: "POST",
        credentials: "same-origin",
        headers: { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" },
      });
      if (!res.ok) {
        accessToken = null;
        return false;
      }
      const data = (await res.json()) as { access: string };
      accessToken = data.access;
      return true;
    } catch {
      return false;
    } finally {
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

type Options = {
  method?: string;
  body?: unknown;
  query?: Record<string, string | number | boolean | null | undefined>;
  tenant?: string | null;
  signal?: AbortSignal;
};

export async function api<T = unknown>(path: string, opts: Options = {}, retried = false): Promise<T> {
  const url = new URL(path.startsWith("/api/") ? path : `/api/${path.replace(/^\//, "")}`, window.location.origin);
  for (const [k, v] of Object.entries(opts.query ?? {})) {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  }
  const headers: Record<string, string> = { Accept: "application/json", "X-Tenant-Host": window.location.host };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const tenant = opts.tenant === undefined ? getSelectedTenant() : opts.tenant;
  if (tenant) headers["X-Tenant"] = tenant;
  let body: BodyInit | undefined;
  if (opts.body instanceof FormData) body = opts.body;
  else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }

  let res: Response;
  try {
    res = await fetch(url.toString(), { method: opts.method ?? "GET", headers, body, credentials: "same-origin", signal: opts.signal });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError(0, { detail: "network", code: "network" });
  }

  if (res.status === 401 && !retried) {
    const ok = await refreshSession();
    if (ok) return api<T>(path, opts, true);
    onAuthLost?.();
  }
  const data = await parse(res);
  if (!res.ok) throw new ApiError(res.status, (data as ApiError["body"]) ?? {});
  return data as T;
}

export const get = <T>(path: string, query?: Options["query"]) => api<T>(path, { query });
export const post = <T>(path: string, body?: unknown) => api<T>(path, { method: "POST", body });
export const patch = <T>(path: string, body?: unknown) => api<T>(path, { method: "PATCH", body });
export const put = <T>(path: string, body?: unknown) => api<T>(path, { method: "PUT", body });
export const del = <T>(path: string) => api<T>(path, { method: "DELETE" });

/** Map DRF field errors to {field: "message"} for forms. */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || !err.body.errors) return {};
  const out: Record<string, string> = {};
  const walk = (obj: unknown, prefix: string) => {
    if (Array.isArray(obj)) {
      if (obj.length && typeof obj[0] === "string") out[prefix] = String(obj[0]);
      else obj.forEach((v, i) => v && walk(v, `${prefix}.${i}`));
    } else if (obj && typeof obj === "object") {
      for (const [k, v] of Object.entries(obj)) walk(v, prefix ? `${prefix}.${k}` : k);
    } else if (typeof obj === "string") out[prefix] = obj;
  };
  walk(err.body.errors, "");
  return out;
}

export { ApiError };
