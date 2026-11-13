"use client";

import type { ApiErrorBody } from "./types";

export class ApiError extends Error {
  status: number;
  body: ApiErrorBody;

  constructor(status: number, body: ApiErrorBody) {
    super(body.detail || `Request failed (${status})`);
    this.status = status;
    this.body = body;
  }

  get code() {
    return this.body.code;
  }
}

/** Browser-side call to the public API of the salon the visitor is on. */
export async function publicFetch<T>(path: string, init: RequestInit & { lang?: string } = {}): Promise<T> {
  const { lang, ...rest } = init;
  const url = new URL(`/api/public/${path}`, window.location.origin);
  if (lang) url.searchParams.set("lang", lang);
  let res: Response;
  try {
    res = await fetch(url.toString(), {
      ...rest,
      headers: {
        Accept: "application/json",
        "X-Tenant-Host": window.location.host,
        ...(rest.body ? { "Content-Type": "application/json" } : {}),
        ...(rest.headers || {}),
      },
    });
  } catch {
    throw new ApiError(0, { detail: "network", code: "network" });
  }
  const text = await res.text();
  const data = text ? safeJson(text) : {};
  if (!res.ok) throw new ApiError(res.status, (data as ApiErrorBody) || {});
  return data as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return { detail: text.slice(0, 200) };
  }
}
