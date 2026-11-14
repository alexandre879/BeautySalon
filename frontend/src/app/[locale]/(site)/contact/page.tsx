import type { Metadata } from "next";

import { ContactDetails, FaqList, MapEmbed } from "@/components/site/HomeSections";
import { container, PageHero, SectionHeading } from "@/components/site/primitives";
import Reveal from "@/components/site/Reveal";
import type { Locale } from "@/i18n/config";
import { getSiteMessages } from "@/i18n/server";
import { cn } from "@/lib/cn";
import { pageMetadata } from "@/lib/seo";
import { getFaq, getSite } from "@/lib/server-api";

type Params = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  const [site, m] = await Promise.all([getSite(locale).catch(() => null), getSiteMessages(locale)]);
  return pageMetadata(site, locale, "/contact", "contact", { title: m.contact.title, description: m.contact.intro });
}

export default async function ContactPage({ params }: Params) {
  const { locale } = await params;
  const [site, faq, m] = await Promise.all([getSite(locale), getFaq(locale), getSiteMessages(locale)]);
  if (!site) return null;
  return (
    <>
      <PageHero eyebrow={site.brand.name} title={site.seo.pages.contact?.title || m.contact.title} intro={m.contact.intro} />
      <div className={cn(container, "grid gap-14 pb-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-20")}>
        <Reveal><ContactDetails site={site} m={m} locale={locale as Locale} /></Reveal>
        <Reveal delay={0.1} className="min-h-[460px] overflow-hidden border border-line bg-surface">
          <MapEmbed site={site} title={m.contact.mapTitle} />
        </Reveal>
      </div>
      {faq && faq.faq.length > 0 && (
        <section className="border-t border-line py-20 md:py-28">
          <div className={cn(container, "grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-24")}>
            <SectionHeading eyebrow={site.brand.name} title={m.contact.faqTitle} className="lg:sticky lg:top-32 lg:self-start" />
            <FaqList items={faq.faq} />
          </div>
        </section>
      )}
    </>
  );
}
