import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import Ambient from "@/components/site/Ambient";
import { FloatingBook } from "@/components/site/fx";
import GlassPointer from "@/components/site/GlassPointer";
import SiteFooter from "@/components/site/SiteFooter";
import SiteHeader from "@/components/site/SiteHeader";
import { SiteProvider } from "@/components/site/SiteContext";
import { I18nProvider } from "@/i18n/client";
import { isLocale, ogLocale, type Locale } from "@/i18n/config";
import { getSiteMessages } from "@/i18n/server";
import { localizeHref } from "@/lib/links";
import { getSite, requestOrigin } from "@/lib/server-api";
import { brandStyle } from "@/lib/theme";

type Params = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  const site = await getSite(locale).catch(() => null);
  if (!site) return { title: "Salon" };
  const origin = await requestOrigin();
  const og = site.seo.og_image;
  return {
    metadataBase: new URL(origin),
    title: { default: site.seo.title || site.brand.name, template: `%s · ${site.brand.name}` },
    description: site.seo.description,
    applicationName: site.brand.name,
    icons: site.brand.favicon ? { icon: site.brand.favicon.sm } : undefined,
    openGraph: {
      type: "website",
      siteName: site.brand.name,
      locale: ogLocale[locale as Locale] ?? "en_US",
      images: og ? [{ url: og.jpg || og.lg, width: og.width, height: og.height }] : undefined,
    },
    twitter: { card: og ? "summary_large_image" : "summary" },
    robots: site.tenant.is_demo ? { index: false, follow: false } : undefined,
  };
}

function structuredData(site: Awaited<ReturnType<typeof getSite>>, origin: string, locale: string) {
  if (!site) return null;
  const dayNames = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  return {
    "@context": "https://schema.org",
    "@type": "BeautySalon",
    name: site.brand.name,
    description: site.brand.short_description || site.seo.description,
    url: `${origin}/${locale}`,
    image: site.seo.og_image ? `${origin}${site.seo.og_image.jpg || site.seo.og_image.lg}` : undefined,
    telephone: site.contact.phone || undefined,
    email: site.contact.email || undefined,
    priceRange: "$$",
    currenciesAccepted: site.booking.currency,
    address: site.contact.address
      ? { "@type": "PostalAddress", streetAddress: site.contact.address, addressLocality: site.contact.city }
      : undefined,
    geo:
      site.contact.latitude && site.contact.longitude
        ? { "@type": "GeoCoordinates", latitude: Number(site.contact.latitude), longitude: Number(site.contact.longitude) }
        : undefined,
    openingHoursSpecification: site.hours
      .filter((h) => !h.is_closed && h.opens_at && h.closes_at)
      .map((h) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: dayNames[h.weekday], opens: h.opens_at, closes: h.closes_at })),
    sameAs: [site.contact.instagram, site.contact.facebook, site.contact.tiktok].filter(Boolean),
  };
}

function Unavailable({ title, text }: { title: string; text: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f3ee] px-6 text-center text-[#1e1a17]">
      <div className="max-w-md">
        <p className="font-display text-display-md">{title}</p>
        <p className="mt-4 text-[#6b645c]">{text}</p>
      </div>
    </main>
  );
}

export default async function SiteLayout({ children, params }: Params & { children: React.ReactNode }) {
  const { locale } = await params;
  if (!isLocale(locale)) redirect("/");
  const [site, m] = await Promise.all([getSite(locale), getSiteMessages(locale)]);
  if (!site) return <Unavailable title={m.common.unavailableTitle} text={m.common.unavailableText} />;

  const h = await headers();
  const pathname = h.get("x-pathname") ?? `/${locale}`;
  if (!site.languages.includes(locale)) {
    redirect(pathname.replace(/^\/[a-z]{2}(?=\/|$)/, `/${site.default_language}`));
  }
  const isHome = pathname === `/${locale}`;
  const overlay = isHome && site.brand.hero_style === "full";
  const origin = await requestOrigin();
  const ld = structuredData(site, origin, locale);

  return (
    <div className={`site-root grain preset-${site.brand.font_preset} relative min-h-screen`} style={brandStyle(site.brand)}>
      <Ambient />
      <GlassPointer />
      <I18nProvider locale={locale} site={m} timeZone={site.booking.timezone}>
        <SiteProvider site={site}>
          <a
            href="#main"
            className="sr-only z-50 bg-primary px-4 py-2 text-on-primary focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
          >
            {m.nav.skipToContent}
          </a>
          {/* One slim strip at most: the salon's promo banner, or the demo notice when there is no banner.
              (Demo salons always repeat the notice in the footer.) */}
          {site.banner ? (
            <div
              className={
                "relative z-10 flex items-center justify-center gap-x-4 px-4 py-2 text-center text-[0.7rem] uppercase tracking-[0.14em] " +
                (site.banner.style === "light" ? "border-b border-line bg-surface text-ink" : site.banner.style === "accent" ? "pill-primary" : "bg-primary text-on-primary")
              }
            >
              <span className="truncate">{site.banner.text}</span>
              {site.banner.link && site.banner.link_label && (
                <Link href={localizeHref(site.banner.link, locale)} className="shrink-0 font-semibold underline underline-offset-4">
                  {site.banner.link_label}
                </Link>
              )}
            </div>
          ) : site.tenant.is_demo ? (
            <div className="relative z-10 border-b border-line px-4 py-2 text-center text-[0.68rem] tracking-[0.06em] text-faint" role="note">
              {m.common.demoNotice}
            </div>
          ) : null}
          <SiteHeader overlay={overlay} />
          <main id="main" className="relative z-[1]">{children}</main>
          <SiteFooter site={site} m={m} locale={locale} />
          {site.booking.enabled && <FloatingBook href={`/${locale}/book`} label={m.nav.book} />}
          {ld && (
            <script
              type="application/ld+json"
              // JSON.stringify output with "<" escaped cannot break out of the script tag.
              dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }}
            />
          )}
        </SiteProvider>
      </I18nProvider>
    </div>
  );
}
