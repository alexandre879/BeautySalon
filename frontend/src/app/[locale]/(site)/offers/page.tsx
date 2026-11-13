import type { Metadata } from "next";

import { OffersList } from "@/components/site/HomeSections";
import { container, PageHero } from "@/components/site/primitives";
import type { Locale } from "@/i18n/config";
import { getSiteMessages } from "@/i18n/server";
import { cn } from "@/lib/cn";
import { pageMetadata } from "@/lib/seo";
import { getOffers, getSite } from "@/lib/server-api";

type Params = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  const [site, m] = await Promise.all([getSite(locale).catch(() => null), getSiteMessages(locale)]);
  return pageMetadata(site, locale, "/offers", "offers", { title: m.offers.title, description: m.offers.intro });
}

export default async function OffersPage({ params }: Params) {
  const { locale } = await params;
  const [site, data, m] = await Promise.all([getSite(locale), getOffers(locale), getSiteMessages(locale)]);
  if (!site || !data) return null;
  return (
    <>
      <PageHero eyebrow={site.brand.name} title={site.seo.pages.offers?.title || m.offers.title} intro={m.offers.intro} />
      <div className={cn(container, "pb-28 pt-6")}>
        {data.offers.length === 0 ? (
          <p className="py-20 text-center text-muted">{m.offers.empty}</p>
        ) : (
          <OffersList offers={data.offers} m={m} locale={locale as Locale} />
        )}
      </div>
    </>
  );
}
