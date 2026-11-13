import type { Metadata } from "next";
import Link from "next/link";

import { container, PageHero } from "@/components/site/primitives";
import Reveal from "@/components/site/Reveal";
import ServiceRow from "@/components/site/ServiceRow";
import type { Locale } from "@/i18n/config";
import { getSiteMessages } from "@/i18n/server";
import { cn } from "@/lib/cn";
import { pageMetadata } from "@/lib/seo";
import { getServices, getSite } from "@/lib/server-api";

type Params = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  const [site, m] = await Promise.all([getSite(locale).catch(() => null), getSiteMessages(locale)]);
  return pageMetadata(site, locale, "/services", "services", { title: m.services.title, description: m.services.intro });
}

export default async function ServicesPage({ params }: Params) {
  const { locale } = await params;
  const [site, data, m] = await Promise.all([getSite(locale), getServices(locale), getSiteMessages(locale)]);
  if (!site || !data) return null;
  const groups = [
    ...data.categories.map((c) => ({ key: c.slug, name: c.name, description: c.description, services: data.services.filter((s) => s.category === c.id) })),
    { key: "other", name: m.services.all, description: "", services: data.services.filter((s) => s.category === null || !data.categories.some((c) => c.id === s.category)) },
  ].filter((g) => g.services.length);

  return (
    <>
      <PageHero eyebrow={site.brand.name} title={site.seo.pages.services?.title || m.services.title} intro={m.services.intro} />
      {groups.length > 1 && (
        <nav aria-label={m.nav.services} className="sticky top-[72px] z-20 border-y border-line bg-canvas/85 backdrop-blur-xl md:top-[88px]">
          <ul className={cn(container, "no-scrollbar flex gap-9 overflow-x-auto py-4")}>
            {groups.map((g, i) => (
              <li key={g.key} className="shrink-0">
                <a href={`#${g.key}`} className="group flex items-baseline gap-2 text-[0.72rem] font-medium uppercase tracking-[0.2em] text-muted transition-colors uppercase-latin hover:text-accent">
                  <span className="font-display text-[0.9rem] normal-case italic tracking-normal text-accent">{String(i + 1).padStart(2, "0")}</span>
                  {g.name}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <div className={cn(container, "pb-28 pt-8")}>
        {groups.length === 0 && <p className="py-20 text-center text-muted">{m.services.empty}</p>}
        {groups.map((g, gi) => (
          <section key={g.key} id={g.key} className="scroll-mt-44 pt-16 md:pt-24" aria-labelledby={`h-${g.key}`}>
            <Reveal className="mb-8 grid gap-4 md:grid-cols-[1fr_1fr] md:items-end">
              <h2 id={`h-${g.key}`} className="font-display text-display-md">
                <span className="mr-4 align-top text-[0.4em] italic text-accent">{String(gi + 1).padStart(2, "0")}</span>
                {g.name}
              </h2>
              {g.description && <p className="max-w-md text-muted md:justify-self-end md:text-right">{g.description}</p>}
            </Reveal>
            <ul className="border-t border-line">
              {g.services.map((s) => (
                <ServiceRow key={s.id} service={s} locale={locale as Locale} m={m} currency={site.booking.currency} bookingEnabled={site.booking.enabled} />
              ))}
            </ul>
          </section>
        ))}
        <p className="mt-16 text-sm text-muted">
          <Link href={`/${locale}/book`} className="inline-flex items-center gap-2 border-b border-accent/50 pb-1 text-[0.74rem] font-semibold uppercase tracking-[0.2em] text-accent hover:border-accent">{m.common.bookAppointment}</Link>
        </p>
      </div>
    </>
  );
}
