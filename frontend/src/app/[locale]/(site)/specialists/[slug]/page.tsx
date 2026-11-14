import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import GalleryGrid from "@/components/site/GalleryGrid";
import { InstagramIcon } from "@/components/site/SocialIcons";
import { ButtonLink, container, Paragraphs, SectionHeading } from "@/components/site/primitives";
import Reveal from "@/components/site/Reveal";
import ServiceRow from "@/components/site/ServiceRow";
import SmartImage from "@/components/ui/SmartImage";
import type { Locale } from "@/i18n/config";
import { fmt, plural, weekdayNames } from "@/i18n/format";
import { getSiteMessages } from "@/i18n/server";
import { cn } from "@/lib/cn";
import { alternates } from "@/lib/seo";
import { getSite, getSpecialistDetail } from "@/lib/server-api";

type Params = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale, slug } = await params;
  const [site, data] = await Promise.all([getSite(locale).catch(() => null), getSpecialistDetail(locale, slug).catch(() => null)]);
  if (!site || !data) return {};
  const s = data.specialist;
  return {
    title: `${s.name} — ${s.title}`,
    description: s.bio.slice(0, 160),
    alternates: alternates(site, locale, `/specialists/${slug}`),
    openGraph: { images: s.photo ? [{ url: s.photo.jpg || s.photo.lg }] : undefined },
  };
}

export default async function SpecialistPage({ params }: Params) {
  const { locale, slug } = await params;
  const [site, data, m] = await Promise.all([getSite(locale), getSpecialistDetail(locale, slug), getSiteMessages(locale)]);
  if (!site || !data) notFound();
  const { specialist: s, services, gallery } = data;
  const loc = locale as Locale;
  const days = weekdayNames(loc, "long");
  const initials = s.name.split(" ").map((p) => p[0]).slice(0, 2).join("");

  return (
    <>
      <div className={cn(container, "pt-10")}>
        <Link href={`/${locale}/specialists`} className="inline-flex items-center gap-2 text-sm text-muted hover:text-ink">
          <ArrowLeft className="size-4" aria-hidden />{m.specialists.title}
        </Link>
      </div>
      <article className={cn(container, "grid gap-12 pb-24 pt-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-20")}>
        <Reveal className="relative aspect-[4/5] overflow-hidden rounded-[6px] bg-surface lg:sticky lg:top-28 lg:self-start">
          {s.photo ? (
            <SmartImage asset={s.photo} alt={s.name} sizes="(min-width: 1024px) 45vw, 100vw" priority className="img-cover" />
          ) : (
            <span className="font-display absolute inset-0 flex items-center justify-center bg-accent-soft text-[7rem] text-accent">{initials}</span>
          )}
        </Reveal>
        <Reveal delay={0.08} className="lg:py-6">
          <p className="eyebrow text-accent">{s.title}</p>
          <h1 className="font-display text-display-lg mt-5 text-balance">{s.name}</h1>
          {s.years_experience ? <p className="mt-4 text-muted">{plural(loc, s.years_experience, m.common.yearsExperience)}</p> : null}
          <Paragraphs text={s.bio} className="mt-8 text-[1.08rem] leading-[1.8] text-ink/80" />
          {s.specializations.length > 0 && (
            <div className="mt-8">
              <h2 className="sr-only">{m.specialists.specializations}</h2>
              <ul className="flex flex-wrap gap-2">
                {s.specializations.map((tag) => <li key={tag} className="rounded-full bg-tint px-3.5 py-1.5 text-sm">{tag}</li>)}
              </ul>
            </div>
          )}
          {s.schedule && (
            <div className="glass mt-10 rounded-[6px] p-6">
              <h2 className="eyebrow mb-4 text-muted">{m.specialists.schedule}</h2>
              <dl className="grid grid-cols-1 gap-x-8 gap-y-2 text-sm sm:grid-cols-2 xl:grid-cols-3">
                {days.map((name, i) => {
                  const windows = s.schedule?.[String(i)] ?? [];
                  return (
                    <div key={name} className={cn("flex justify-between gap-3", !windows.length && "text-faint")}>
                      <dt>{name}</dt>
                      <dd className="whitespace-nowrap tabular-nums">{windows.length ? windows.map((w) => `${w.start}–${w.end}`).join(", ") : m.specialists.dayOff}</dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          )}
          <div className="mt-10 flex flex-wrap items-center gap-4">
            {site.booking.enabled && s.bookable && (
              <ButtonLink href={`/book?employee=${s.id}`} locale={locale} arrow>{fmt(m.specialists.bookWith, { name: s.name.split(" ")[0] })}</ButtonLink>
            )}
            {s.instagram_url && (
              <a href={s.instagram_url} target="_blank" rel="noopener noreferrer" className="glass flex size-[54px] items-center justify-center rounded-full" aria-label="Instagram">
                <InstagramIcon className="size-5" />
              </a>
            )}
          </div>
          {services.length > 0 && (
            <section className="mt-16">
              <h2 className="mb-5 text-[0.66rem] uppercase tracking-[0.22em] text-muted">{m.specialists.services}</h2>
              <ul className="border-t border-line">
                {services.map((svc) => <ServiceRow key={svc.id} service={svc} locale={loc} m={m} currency={site.booking.currency} bookingEnabled={site.booking.enabled} />)}
              </ul>
            </section>
          )}
        </Reveal>
      </article>
      {gallery.length > 0 && (
        <section className="py-20 md:py-28">
          <div className={container}>
            <SectionHeading eyebrow={s.name} title={m.specialists.portfolio} className="mb-12" />
            <GalleryGrid images={gallery} />
          </div>
        </section>
      )}
    </>
  );
}
