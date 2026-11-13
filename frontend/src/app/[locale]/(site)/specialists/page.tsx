import type { Metadata } from "next";

import { SpecialistCard } from "@/components/site/HomeSections";
import { container, PageHero } from "@/components/site/primitives";
import Reveal from "@/components/site/Reveal";
import type { Locale } from "@/i18n/config";
import { getSiteMessages } from "@/i18n/server";
import { cn } from "@/lib/cn";
import { pageMetadata } from "@/lib/seo";
import { getSite, getSpecialists } from "@/lib/server-api";

type Params = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  const [site, m] = await Promise.all([getSite(locale).catch(() => null), getSiteMessages(locale)]);
  return pageMetadata(site, locale, "/specialists", "specialists", { title: m.specialists.title, description: m.specialists.intro });
}

export default async function SpecialistsPage({ params }: Params) {
  const { locale } = await params;
  const [site, data, m] = await Promise.all([getSite(locale), getSpecialists(locale), getSiteMessages(locale)]);
  if (!site || !data) return null;
  return (
    <>
      <PageHero eyebrow={site.brand.name} title={site.seo.pages.specialists?.title || m.specialists.title} intro={m.specialists.intro} />
      <div className={cn(container, "pb-28")}>
        {data.specialists.length === 0 ? (
          <p className="py-20 text-center text-muted">{m.specialists.empty}</p>
        ) : (
          <ul className="grid grid-cols-1 gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
            {data.specialists.map((s, i) => (
              <Reveal as="li" key={s.id} delay={(i % 3) * 0.08}>
                <SpecialistCard s={s} locale={locale as Locale} m={m} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" />
              </Reveal>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
