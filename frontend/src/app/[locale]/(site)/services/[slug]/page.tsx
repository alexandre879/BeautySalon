import { ArrowLeft, Clock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import GalleryGrid from "@/components/site/GalleryGrid";
import { SpecialistCard } from "@/components/site/HomeSections";
import { ButtonLink, container, Paragraphs, priceText } from "@/components/site/primitives";
import Reveal from "@/components/site/Reveal";
import ServiceRow from "@/components/site/ServiceRow";
import SmartImage from "@/components/ui/SmartImage";
import type { Locale } from "@/i18n/config";
import { formatDuration } from "@/i18n/format";
import { getSiteMessages } from "@/i18n/server";
import { cn } from "@/lib/cn";
import { alternates } from "@/lib/seo";
import { getServiceDetail, getSite, requestOrigin } from "@/lib/server-api";

type Params = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale, slug } = await params;
  const [site, data] = await Promise.all([getSite(locale).catch(() => null), getServiceDetail(locale, slug).catch(() => null)]);
  if (!site || !data) return {};
  const s = data.service;
  return {
    title: s.name,
    description: s.short_description || s.description.slice(0, 160),
    alternates: alternates(site, locale, `/services/${slug}`),
    openGraph: { title: s.name, images: s.image ? [{ url: s.image.jpg || s.image.lg }] : undefined },
  };
}

export default async function ServiceDetailPage({ params }: Params) {
  const { locale, slug } = await params;
  const [site, data, m] = await Promise.all([getSite(locale), getServiceDetail(locale, slug), getSiteMessages(locale)]);
  if (!site || !data) notFound();
  const { service, category, specialists, related, gallery } = data;
  const loc = locale as Locale;
  const price = priceText(service, loc, site.booking.currency, m);
  const origin = await requestOrigin();
  const ld = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: service.name,
    description: service.description || service.short_description,
    provider: { "@type": "BeautySalon", name: site.brand.name },
    offers: service.final_price ? { "@type": "Offer", price: service.final_price, priceCurrency: site.booking.currency } : undefined,
    image: service.image ? `${origin}${service.image.jpg || service.image.lg}` : undefined,
  };

  return (
    <>
      <div className={cn(container, "pt-10")}>
        <Link href={`/${locale}/services${category ? `#${category.slug}` : ""}`} className="inline-flex items-center gap-2 text-[0.72rem] uppercase tracking-[0.2em] text-muted hover:text-accent">
          <ArrowLeft className="size-4" aria-hidden />{category?.name || m.nav.services}
        </Link>
      </div>
      <article className={cn(container, "grid gap-12 pb-24 pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-20")}>
        <Reveal className="relative">
          <span aria-hidden className="absolute -right-3 -top-3 h-full w-full border border-accent/40 md:-right-5 md:-top-5" />
          <div className="relative aspect-[4/5] overflow-hidden bg-surface">
            {service.image && <SmartImage asset={service.image} alt={service.name} sizes="(min-width: 1024px) 50vw, 100vw" priority className="img-cover" />}
          </div>
        </Reveal>
        <Reveal delay={0.08} className="lg:py-10">
          {category && <p className="eyebrow mb-6 inline-flex items-center gap-3 text-accent"><span aria-hidden className="h-px w-10 bg-current opacity-60" />{category.name}</p>}
          <h1 className="font-display text-display-lg text-balance">{service.name}</h1>
          <dl className="mt-12 grid grid-cols-2 border-y border-line">
            <div className="py-6 pr-4">
              <dt className="text-[0.66rem] uppercase tracking-[0.22em] text-muted">{m.services.duration}</dt>
              <dd className="mt-3 flex items-center gap-2 font-display text-[1.7rem] leading-none"><Clock className="size-4 text-accent" aria-hidden />{formatDuration(loc, service.duration_minutes)}</dd>
            </div>
            <div className="border-l border-line py-6 pl-6">
              <dt className="text-[0.66rem] uppercase tracking-[0.22em] text-muted">{m.services.price}</dt>
              <dd className="mt-3 font-display text-[1.7rem] leading-none tabular-nums">
                {price.original && <s className="mr-2 text-[0.6em] text-faint">{price.original}</s>}
                <span className="gold-text">{price.current || m.common.priceOnRequest}</span>
                {service.offer_badge && <span className="ml-3 inline-block translate-y-[-0.3em] rounded-full border border-accent/60 px-2.5 py-0.5 align-middle font-sans text-[0.6rem] font-semibold tracking-[0.14em] text-accent">{service.offer_badge}</span>}
              </dd>
            </div>
          </dl>
          <Paragraphs text={service.description || service.short_description} className="mt-10 text-[1.05rem] leading-[1.9] text-muted" />
          {site.booking.enabled && service.bookable && (
            <ButtonLink href={`/book?service=${service.id}`} locale={locale} className="mt-10" arrow>{m.services.bookThis}</ButtonLink>
          )}
        </Reveal>
      </article>

      {specialists.length > 0 && (
        <section className="py-20 md:py-28">
          <div className={container}>
            <h2 className="font-display text-display-md mb-12">{m.services.specialists}</h2>
            <ul className="grid grid-cols-2 gap-6 md:grid-cols-4 md:gap-8">
              {specialists.map((s) => <li key={s.id}><SpecialistCard s={s} locale={loc} m={m} /></li>)}
            </ul>
          </div>
        </section>
      )}

      {gallery.length > 0 && (
        <section className="py-20 md:py-28">
          <div className={container}>
            <h2 className="font-display text-display-md mb-12">{m.services.results}</h2>
            <GalleryGrid images={gallery} />
          </div>
        </section>
      )}

      {related.length > 0 && (
        <section className="py-20 md:py-28">
          <div className={container}>
            <h2 className="font-display text-display-md mb-6">{m.services.related}</h2>
            <ul className="border-t border-line">
              {related.map((s) => <ServiceRow key={s.id} service={s} locale={loc} m={m} currency={site.booking.currency} bookingEnabled={site.booking.enabled} />)}
            </ul>
          </div>
        </section>
      )}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
    </>
  );
}
