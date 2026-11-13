"use client";

import { useAdminI18n } from "@/i18n/client";
import { formatMoney, longDate } from "@/i18n/format";
import type { SalonSettings } from "@/lib/admin-types";

import { useResource } from "./hooks";
import { hhmm, zonedDay } from "./time";

/** Salon-level formatting (timezone + currency) for admin screens. */
export function useSalon() {
  const { locale } = useAdminI18n();
  const { data } = useResource<SalonSettings>("admin/settings/");
  const tz = data?.timezone ?? "Asia/Tbilisi";
  const currency = data?.currency ?? "GEL";
  return {
    settings: data,
    tz,
    currency,
    money: (v: string | number | null | undefined) => formatMoney(locale, v, currency),
    time: (iso: string) => hhmm(iso, tz),
    day: (iso: string) => zonedDay(iso, tz),
    dateLabel: (iso: string, withYear = false) => longDate(locale, zonedDay(iso, tz), withYear),
  };
}
