import "../globals.css";

import type { Viewport } from "next";
import { notFound } from "next/navigation";

import { isLocale } from "@/i18n/config";

import { fontVariables } from "../fonts";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <html lang={locale} className={fontVariables} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
