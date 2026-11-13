"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { useAdminI18n } from "@/i18n/client";
import {
  api, getSelectedTenant, post, refreshSession, setAccessToken, setAuthLostHandler, setSelectedTenant,
} from "@/lib/admin-api";
import type { MePayload } from "@/lib/admin-types";

type AuthState = {
  me: MePayload;
  can: (perm: string) => boolean;
  reloadMe: () => Promise<void>;
  switchTenant: (slug: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("AuthProvider missing");
  return ctx;
}

export function AuthProvider({ children, fallback }: { children: React.ReactNode; fallback: React.ReactNode }) {
  const router = useRouter();
  const { locale } = useAdminI18n();
  const [me, setMe] = useState<MePayload | null>(null);
  const [status, setStatus] = useState<"loading" | "ready">("loading");

  const toLogin = useCallback(
    (expired = false) => {
      setAccessToken(null);
      const next = encodeURIComponent(window.location.pathname + window.location.search);
      router.replace(`/${locale}/admin/login?next=${next}${expired ? "&expired=1" : ""}`);
    },
    [router, locale],
  );

  const loadMe = useCallback(async () => {
    const data = await api<MePayload>("auth/me/");
    if (!data.active && data.memberships.length > 0) {
      // Remembered tenant no longer valid: fall back to the first membership.
      setSelectedTenant(data.memberships[0].tenant.slug);
      const retry = await api<MePayload>("auth/me/");
      setMe(retry);
      return;
    }
    if (data.active && getSelectedTenant() !== data.active.tenant.slug && !data.user.is_superadmin) {
      setSelectedTenant(data.active.tenant.slug);
    }
    setMe(data);
  }, []);

  useEffect(() => {
    setAuthLostHandler(() => toLogin(true));
    (async () => {
      const ok = await refreshSession();
      if (!ok) return toLogin();
      try {
        await loadMe();
        setStatus("ready");
      } catch {
        toLogin();
      }
    })();
    return () => setAuthLostHandler(null);
  }, [loadMe, toLogin]);

  const value = useMemo<AuthState | null>(() => {
    if (!me) return null;
    const perms = new Set(me.active?.permissions ?? []);
    return {
      me,
      can: (perm) => me.user.is_superadmin || perms.has(perm),
      reloadMe: loadMe,
      switchTenant: async (slug) => {
        setSelectedTenant(slug);
        await loadMe();
        router.push(`/${locale}/admin`);
      },
      logout: async () => {
        try {
          await fetch("/api/auth/logout/", { method: "POST", headers: { "X-Requested-With": "XMLHttpRequest" } });
        } finally {
          setAccessToken(null);
          setSelectedTenant(null);
          router.replace(`/${locale}/admin/login`);
        }
      },
    };
  }, [me, loadMe, router, locale]);

  if (status !== "ready" || !value) return <>{fallback}</>;
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export { post };
