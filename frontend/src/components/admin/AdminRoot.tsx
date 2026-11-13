"use client";

import { I18nProvider } from "@/i18n/client";
import type { Locale } from "@/i18n/config";
import type { AdminMessages, SiteMessages } from "@/i18n/messages/types";

import { FeedbackProvider } from "./ui";

export default function AdminRoot({ locale, admin, site, children }: { locale: Locale; admin: AdminMessages; site: SiteMessages; children: React.ReactNode }) {
  return (
    <I18nProvider locale={locale} admin={admin} site={site}>
      <FeedbackProvider>{children}</FeedbackProvider>
    </I18nProvider>
  );
}
