import "server-only";

import { isLocale, type Locale } from "./config";
import type { AdminMessages, SiteMessages } from "./messages/types";

const siteLoaders: Record<Locale, () => Promise<{ default: SiteMessages }>> = {
  ka: () => import("./messages/site.ka"),
  en: () => import("./messages/site.en"),
  ru: () => import("./messages/site.ru"),
};
const adminLoaders: Record<Locale, () => Promise<{ default: AdminMessages }>> = {
  ka: () => import("./messages/admin.ka"),
  en: () => import("./messages/admin.en"),
  ru: () => import("./messages/admin.ru"),
};

export async function getSiteMessages(locale: string): Promise<SiteMessages> {
  return (await siteLoaders[isLocale(locale) ? locale : "en"]()).default;
}

export async function getAdminMessages(locale: string): Promise<AdminMessages> {
  return (await adminLoaders[isLocale(locale) ? locale : "en"]()).default;
}
