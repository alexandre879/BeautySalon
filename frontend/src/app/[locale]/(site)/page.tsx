import type { Metadata } from "next";

import { SECTION_COMPONENTS } from "@/components/site/HomeSections";
import type { Locale } from "@/i18n/config";
import { getSiteMessages } from "@/i18n/server";
import { pageMetadata } from "@/lib/seo";
import { getHome, getSite } from "@/lib/server-api";

type Params = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  const site = await getSite(locale).catch(() => null);
  return pageMetadata(site, locale, "", "home", { title: site?.seo.title, image: site?.seo.og_image });
}

export default async function HomePage({ params }: Params) {
  const { locale } = await params;
  const [site, home, m] = await Promise.all([getSite(locale), getHome(locale), getSiteMessages(locale)]);
  if (!site || !home) return null;
  const hasHero = home.sections.some((s) => s.kind === "hero");
  const featured = home.sections.find((s) => s.kind === "featured_services")?.data.services ?? [];
  return (
    <>
      {!hasHero && <h1 className="sr-only">{site.brand.name}</h1>}
      {home.sections.map((section, i) => {
        const Component = SECTION_COMPONENTS[section.kind];
        if (!Component) return null;
        return <Component key={section.id} section={section} site={site} m={m} locale={locale as Locale} first={i === 0} featured={featured} />;
      })}
    </>
  );
}
