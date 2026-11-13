"use client";

import { ArrowLeft, Eye, EyeOff, KeyRound } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { useAdminI18n } from "@/i18n/client";
import { setAccessToken, setSelectedTenant } from "@/lib/admin-api";
import type { MePayload } from "@/lib/admin-types";
import { localeShort, locales } from "@/i18n/config";
import { switchLocalePath } from "@/components/site/LanguageSwitcher";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

import { Button, Field, Input } from "./ui";

function Frame({ children }: { children: React.ReactNode }) {
  const { locale } = useAdminI18n();
  const pathname = usePathname();
  const platform = process.env.NEXT_PUBLIC_PLATFORM_NAME || "Salon Studio";
  return (
    <div className="flex min-h-screen flex-col bg-a-bg">
      <header className="flex items-center justify-between px-6 py-5">
        <span className="flex items-center gap-2.5 text-[0.95rem] font-semibold">
          <span className="flex size-8 items-center justify-center rounded-lg bg-a-accent text-a-on-accent"><KeyRound className="size-4" /></span>
          {platform}
        </span>
        <nav className="flex gap-1">
          {locales.map((l) => (
            <a key={l} href={switchLocalePath(pathname, l) + (typeof window !== "undefined" ? window.location.search : "")} lang={l} className={cn("rounded-md px-2 py-1 text-[0.75rem] font-medium", l === locale ? "bg-a-accent-soft text-a-accent" : "text-a-muted hover:bg-a-hover")}>
              {localeShort[l]}
            </a>
          ))}
        </nav>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-16">
        <div className="w-full max-w-[400px]">{children}</div>
      </main>
    </div>
  );
}

export function LoginScreen() {
  const { m, locale } = useAdminI18n();
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(params.get("expired") ? m.auth.sessionExpired : null);
  const [busy, setBusy] = useState(false);
  const [isDemo, setIsDemo] = useState(false);

  useEffect(() => {
    fetch("/api/public/site/", { headers: { "X-Tenant-Host": window.location.host } })
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => s?.tenant?.is_demo && setIsDemo(true))
      .catch(() => undefined);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login/", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json().catch(() => ({}))) as MePayload & { access?: string; detail?: string };
      if (res.status === 429) throw new Error(m.auth.tooMany);
      if (!res.ok || !data.access) throw new Error(m.auth.invalid);
      setAccessToken(data.access);
      const first = data.active?.tenant.slug ?? data.memberships[0]?.tenant.slug ?? null;
      setSelectedTenant(first);
      const next = params.get("next");
      if (next && next.startsWith(`/`) && !next.startsWith("//")) router.replace(next);
      else if (!data.memberships.length && data.user.is_superadmin) router.replace(`/${locale}/admin/platform`);
      else if (!data.memberships.length) throw new Error(m.auth.noAccess);
      else router.replace(`/${locale}/admin`);
    } catch (err) {
      setError((err as Error).message || m.common.errorGeneric);
      setBusy(false);
    }
  };

  return (
    <Frame>
      <h1 className="text-[1.6rem] font-semibold tracking-tight">{m.auth.title}</h1>
      <p className="mt-1.5 text-a-muted">{m.auth.subtitle}</p>
      <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
        {error && <div role="alert" className="rounded-lg border border-a-danger/30 bg-a-danger-soft px-3.5 py-2.5 text-[0.85rem] text-a-danger">{error}</div>}
        <Field label={m.auth.email} htmlFor="email">
          <Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required className="h-11" />
        </Field>
        <Field label={m.auth.password} htmlFor="password">
          <div className="relative">
            <Input id="password" type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required className="h-11 pr-11" />
            <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-1 top-1 flex size-9 items-center justify-center text-a-faint hover:text-a-text" aria-label={show ? "Hide password" : "Show password"}>
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </Field>
        <div className="flex justify-end">
          <Link href={`/${locale}/admin/forgot-password`} className="text-[0.8rem] text-a-accent hover:underline">{m.auth.forgot}</Link>
        </div>
        <Button type="submit" variant="primary" size="lg" loading={busy} className="w-full justify-center">
          {busy ? m.auth.signingIn : m.auth.signIn}
        </Button>
      </form>
      {isDemo && (
        <div className="mt-8 rounded-xl border border-a-line bg-a-panel p-4 text-[0.8rem] leading-relaxed text-a-muted">
          <p className="mb-1 font-medium text-a-text">{m.auth.demoTitle}</p>
          <p>{m.auth.demoText}</p>
        </div>
      )}
    </Frame>
  );
}

export function ForgotScreen() {
  const { m, locale } = useAdminI18n();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/password-reset/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
      if (res.status === 429) throw new Error(m.auth.tooMany);
      if (!res.ok) throw new Error(m.common.errorGeneric);
      setSent(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame>
      <h1 className="text-[1.5rem] font-semibold tracking-tight">{m.auth.forgotTitle}</h1>
      <p className="mt-1.5 text-a-muted">{m.auth.forgotText}</p>
      {sent ? (
        <div role="status" className="mt-8 rounded-lg border border-a-success/30 bg-a-success-soft px-4 py-3 text-[0.85rem] text-a-success">{m.auth.linkSent}</div>
      ) : (
        <form onSubmit={submit} className="mt-8 space-y-4">
          {error && <div role="alert" className="rounded-lg bg-a-danger-soft px-3.5 py-2.5 text-[0.85rem] text-a-danger">{error}</div>}
          <Field label={m.auth.email} htmlFor="email">
            <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="h-11" />
          </Field>
          <Button type="submit" variant="primary" size="lg" loading={busy} className="w-full justify-center">{busy ? m.auth.sending : m.auth.sendLink}</Button>
        </form>
      )}
      <Link href={`/${locale}/admin/login`} className="mt-6 inline-flex items-center gap-2 text-[0.85rem] text-a-muted hover:text-a-text"><ArrowLeft className="size-4" />{m.auth.backToSignIn}</Link>
    </Frame>
  );
}

export function ResetScreen() {
  const { m, locale } = useAdminI18n();
  const params = useSearchParams();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) return setError(m.auth.mismatch);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/password-reset/confirm/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: params.get("uid"), token: params.get("token"), new_password: pw }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const fieldMsg = data?.errors?.new_password?.[0] ?? (Array.isArray(data?.errors?.non_field_errors) ? data.errors.non_field_errors[0] : null);
        throw new Error(fieldMsg || (data?.detail && data.code !== "invalid" ? data.detail : m.auth.resetInvalid));
      }
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame>
      <h1 className="text-[1.5rem] font-semibold tracking-tight">{m.auth.resetTitle}</h1>
      {done ? (
        <>
          <div role="status" className="mt-8 rounded-lg border border-a-success/30 bg-a-success-soft px-4 py-3 text-[0.85rem] text-a-success">{m.auth.resetDone}</div>
          <Link href={`/${locale}/admin/login`} className="mt-6 inline-block text-a-accent hover:underline">{m.auth.signIn}</Link>
        </>
      ) : (
        <form onSubmit={submit} className="mt-8 space-y-4">
          {error && <div role="alert" className="rounded-lg bg-a-danger-soft px-3.5 py-2.5 text-[0.85rem] text-a-danger">{error}</div>}
          <Field label={m.auth.newPassword} hint={m.auth.passwordHint} htmlFor="pw">
            <Input id="pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required className="h-11" />
          </Field>
          <Field label={m.auth.confirmPassword} htmlFor="pw2">
            <Input id="pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required className="h-11" />
          </Field>
          <Button type="submit" variant="primary" size="lg" loading={busy} className="w-full justify-center">{m.common.save}</Button>
        </form>
      )}
    </Frame>
  );
}
