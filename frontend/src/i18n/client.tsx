"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

import type { Locale } from "./config";
import * as F from "./format";
import type { AdminMessages, SiteMessages } from "./messages/types";

type Ctx = { locale: Locale; site?: SiteMessages; admin?: AdminMessages; timeZone?: string };
const I18nContext = createContext<Ctx | null>(null);

export function I18nProvider({ locale, site, admin, timeZone, children }: Ctx & { children: ReactNode }) {
  const value = useMemo(() => ({ locale, site, admin, timeZone }), [locale, site, admin, timeZone]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

function useCtx(): Ctx {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("I18nProvider missing");
  return ctx;
}

function helpers(locale: Locale, timeZone?: string) {
  return {
    fmt: F.fmt,
    plural: (n: number, forms: F.PluralForms) => F.plural(locale, n, forms),
    money: (amount: string | number | null | undefined, currency: string) => F.formatMoney(locale, amount, currency),
    number: (value: number, options?: Intl.NumberFormatOptions) => F.formatNumber(locale, value, options),
    date: (value: string | Date, options?: Intl.DateTimeFormatOptions) => F.formatDate(locale, value, options, timeZone),
    time: (value: string | Date) => F.formatTime(locale, value, timeZone),
    duration: (minutes: number) => F.formatDuration(locale, minutes),
  };
}

export function useSiteI18n() {
  const { locale, site, timeZone } = useCtx();
  if (!site) throw new Error("Site messages not provided");
  return { locale, m: site, timeZone, ...helpers(locale, timeZone) };
}

export function useAdminI18n() {
  const { locale, admin, site, timeZone } = useCtx();
  if (!admin) throw new Error("Admin messages not provided");
  return { locale, m: admin, site, timeZone, ...helpers(locale, timeZone) };
}
