import { ArrowLeft, Clock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import GalleryGrid from "@/components/site/GalleryGrid";
import { ButtonLink, container, Paragraphs, priceText, SectionHeading } from "@/components/site/primitives";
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

  const description = service.description && service.description !== service.short_description ? service.description : "";

  return (
    <>
      <div className={cn(container, "pt-8 md:pt-10")}>
        <Link href={`/${locale}/services${category ? `#${category.slug}` : ""}`} className="inline-flex items-center gap-2 text-[0.72rem] uppercase tracking-[0.2em] text-muted hover:text-accent">
          <ArrowLeft className="size-4" aria-hidden />{category?.name || m.nav.services}
        </Link>
      </div>
      <article className={cn(container, "grid gap-12 pb-20 pt-8 md:pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-20 lg:pb-28")}>
        <Reveal className="relative lg:sticky lg:top-28 lg:self-start">
          <span aria-hidden className="absolute -right-3 -top-3 h-full w-full border border-accent/40 md:-right-5 md:-top-5" />
          <div className="relative aspect-[4/5] overflow-hidden bg-surface">
            {service.image && <SmartImage asset={service.image} alt={service.name} sizes="(min-width: 1024px) 50vw, 100vw" priority className="img-cover" />}
            {service.offer_badge && (
              <span className="absolute left-5 top-5 rounded-full bg-canvas/80 px-3.5 py-1.5 text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-accent backdrop-blur">{service.offer_badge}</span>
            )}
          </div>
        </Reveal>
        <Reveal delay={0.08} className="lg:py-6">
          {category && <p className="eyebrow mb-6 inline-flex items-center gap-3 text-accent"><span aria-hidden className="h-px w-10 bg-current opacity-60" />{category.name}</p>}
          <h1 className="font-display text-display-lg text-balance">{service.name}</h1>
          {service.short_description && <p className="mt-6 max-w-xl text-[1.12rem] leading-relaxed text-muted text-pretty">{service.short_description}</p>}

          <dl className="mt-10 grid grid-cols-2 border-y border-line">
            <div className="py-6 pr-4">
              <dt className="text-[0.66rem] uppercase tracking-[0.22em] text-muted">{m.services.duration}</dt>
              <dd className="mt-3 flex items-center gap-2 font-display text-[1.7rem] leading-none"><Clock className="size-4 text-accent" aria-hidden />{formatDuration(loc, service.duration_minutes)}</dd>
            </div>
            <div className="border-l border-line py-6 pl-6">
              <dt className="text-[0.66rem] uppercase tracking-[0.22em] text-muted">{m.services.price}</dt>
              <dd className="mt-3 font-display text-[1.7rem] leading-none tabular-nums">
                {price.original && <s className="mr-2 text-[0.6em] text-faint">{price.original}</s>}
                <span className="gold-text">{price.current || m.common.priceOnRequest}</span>
              </dd>
            </div>
          </dl>

          {site.booking.enabled && service.bookable && (
            <ButtonLink href={`/book?service=${service.id}`} locale={locale} className="mt-10 w-full sm:w-auto" arrow>{m.services.bookThis}</ButtonLink>
          )}

          {specialists.length > 0 && (
            <div className="mt-12">
              <p className="mb-5 text-[0.66rem] uppercase tracking-[0.22em] text-muted">{m.services.performedBy}</p>
              <ul className="flex flex-wrap gap-3">
                {specialists.map((sp) => (
                  <li key={sp.id}>
                    <Link href={`/${locale}/specialists/${sp.slug}`} className="group flex items-center gap-3 rounded-full border border-line py-1.5 pl-1.5 pr-5 transition-colors hover:border-accent/60">
                      <span className="size-10 shrink-0 overflow-hidden rounded-full bg-surface">
                        {sp.photo ? (
                          <SmartImage asset={sp.photo} alt="" sizes="40px" className="img-cover grayscale transition-[filter] duration-500 group-hover:grayscale-0" />
                        ) : (
                          <span className="font-display flex h-full items-center justify-center text-[0.95rem] text-accent">{sp.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>
                        )}
                      </span>
                      <span className="leading-tight">
                        <span className="block text-[0.92rem] transition-colors group-hover:text-accent">{sp.name}</span>
                        <span className="block text-[0.72rem] text-muted">{sp.title}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {description && (
            <div className="mt-12 border-t border-line pt-10">
              <p className="mb-5 text-[0.66rem] uppercase tracking-[0.22em] text-muted">{m.services.aboutTreatment}</p>
              <Paragraphs text={description} className="text-[1.02rem] leading-[1.9] text-muted" />
            </div>
          )}

          {site.booking.cancellation_policy && (
            <p className="mt-10 border-l-2 border-accent/50 pl-4 text-[0.85rem] leading-relaxed text-faint">{site.booking.cancellation_policy}</p>
          )}
        </Reveal>
      </article>

      {gallery.length > 0 && (
        <section className="border-t border-line py-20 md:py-24">
          <div className={container}>
            <SectionHeading eyebrow={service.name} title={m.services.results} className="mb-12" />
            <GalleryGrid images={gallery} />
          </div>
        </section>
      )}

      {related.length > 0 && (
        <section className="border-t border-line py-20 md:py-24">
          <div className={container}>
            <SectionHeading eyebrow={category?.name || m.nav.services} title={m.services.related} className="mb-10" />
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
