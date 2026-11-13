import { ArrowUpRight, MapPin, Phone, Star } from "lucide-react";
import Link from "next/link";

import type { Locale } from "@/i18n/config";
import { fmt, formatDate, plural } from "@/i18n/format";
import type { SiteMessages } from "@/i18n/messages/types";
import { cn } from "@/lib/cn";
import { mapsHref, telHref, whatsappHref } from "@/lib/links";
import { isDark } from "@/lib/theme";
import type { HomeSection, PublicService, Site, Specialist } from "@/lib/types";

import SmartImage from "../ui/SmartImage";
import { Counter, ImageReveal, Parallax, RevealTitle, Rich, RotatingBadge, WordTicker } from "./fx";
import GalleryGrid from "./GalleryGrid";
import HeroBookingCard from "./HeroBookingCard";
import { ButtonLink, container, Eyebrow, Paragraphs, Section, SectionHeading } from "./primitives";
import Reveal from "./Reveal";
import ServicesShowcase from "./ServicesShowcase";
import { groupHours, SocialLinks } from "./SiteFooter";
import TestimonialCarousel from "./TestimonialCarousel";

export type SectionProps = {
  section: HomeSection;
  site: Site;
  m: SiteMessages;
  locale: Locale;
  first?: boolean;
  featured?: PublicService[];
  index?: number;
};
type Props = SectionProps;

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

function Buttons({ section, locale, tone = "default" }: { section: HomeSection; locale: Locale; tone?: "default" | "light" }) {
  if (!section.primary_button && !section.secondary_button) return null;
  return (
    <div className="mt-11 flex flex-wrap gap-3">
      {section.primary_button && <ButtonLink href={section.primary_button.link} locale={locale} arrow>{section.primary_button.label}</ButtonLink>}
      {section.secondary_button && <ButtonLink href={section.secondary_button.link} locale={locale} variant="outline" tone={tone}>{section.secondary_button.label}</ButtonLink>}
    </div>
  );
}

function todayHours(site: Site) {
  const wd = new Intl.DateTimeFormat("en-US", { timeZone: site.booking.timezone, weekday: "short" }).format(new Date());
  return site.hours[["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(wd)];
}

/** Two live facts under the hero: rating and today's opening hours. */
function FactStrip({ site, m, locale, tone = "light", className }: { site: Site; m: SiteMessages; locale: Locale; tone?: "light" | "default"; className?: string }) {
  const today = todayHours(site);
  const open = today && !today.is_closed && today.opens_at && today.closes_at;
  const facts: React.ReactNode[] = [];
  if (site.stats.rating_avg && site.stats.rating_count) {
    facts.push(
      <span key="r" className="flex items-center gap-2">
        <span className="flex gap-0.5 text-accent">{Array.from({ length: 5 }, (_, i) => <Star key={i} className="size-3 fill-current" aria-hidden />)}</span>
        <span className="tabular-nums">{site.stats.rating_avg.toFixed(1)}</span>
        <span className="opacity-60">· {plural(locale, site.stats.rating_count, m.home.reviews)}</span>
      </span>,
    );
  }
  facts.push(
    <span key="o" className="flex items-center gap-2">
      <span className={cn("size-1.5 rounded-full", open ? "live-dot bg-[#34c759]" : "bg-current opacity-40")} aria-hidden />
      {open ? fmt(m.home.openToday, { hours: `${today.opens_at}–${today.closes_at}` }) : m.home.closedToday}
    </span>,
  );
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-8 gap-y-3 text-[0.72rem] uppercase tracking-[0.14em]", tone === "light" ? "text-white/80" : "text-muted", className)}>
      {facts.map((f, i) => <li key={i}>{f}</li>)}
    </ul>
  );
}

/* ----------------------------------------------------------------- hero */
export function HeroSection({ section, site, locale, m, featured = [] }: Props) {
  const title = section.title || site.brand.name;
  const subtitle = section.subtitle || site.brand.short_description;
  const ticker = section.items.length ? section.items.map((i) => i.title).filter(Boolean) : featured.map((s) => s.name);
  const style = site.brand.hero_style;
  const portrait = !!section.image && section.image.width < section.image.height;

  const copy = (tone: "light" | "default", center = false) => (
    <>
      {section.eyebrow && <Reveal><Eyebrow tone={tone} className="mb-8">{section.eyebrow}</Eyebrow></Reveal>}
      <RevealTitle
        as="h1"
        text={title}
        delay={0.3}
        className={cn("font-display text-display-xl max-w-5xl text-balance", tone === "light" && "[text-shadow:0_4px_40px_rgb(0_0_0/0.35)]", center && "mx-auto")}
      />
      {subtitle && (
        <Reveal delay={0.7}>
          <p className={cn("mt-8 max-w-lg text-[1.08rem] leading-relaxed text-pretty", tone === "light" ? "text-white/75" : "text-muted", center && "mx-auto")}>{subtitle}</p>
        </Reveal>
      )}
      <Reveal delay={0.85}>
        <div className={cn(center && "flex justify-center")}><Buttons section={section} locale={locale} tone={tone} /></div>
        <div className={cn("mt-10 border-t pt-6", tone === "light" ? "border-white/15" : "border-line")}>
          <FactStrip site={site} m={m} locale={locale} tone={tone} className={cn(center && "justify-center")} />
        </div>
      </Reveal>
    </>
  );

  let hero: React.ReactNode;
  if (style === "split") {
    hero = (
      <section id={section.anchor} className="relative overflow-hidden">
        <div className={cn(container, "grid items-center gap-16 pb-20 pt-10 lg:min-h-[calc(100svh-96px)] lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-20 lg:pb-16")}>
          <div className="order-2 lg:order-1">{copy("default")}</div>
          <div className="relative order-1 mx-auto w-full max-w-[520px] lg:order-2">
            <span aria-hidden className="absolute -right-4 -top-4 h-full w-full rounded-t-full border border-accent/50 md:-right-6 md:-top-6" />
            <ImageReveal className="relative aspect-[4/5] rounded-t-full bg-surface">
              {section.image && <SmartImage asset={section.image} alt="" sizes="(min-width: 1024px) 40vw, 90vw" priority className="img-cover" />}
            </ImageReveal>
            {site.booking.enabled && (
              <div className="absolute -bottom-10 -left-6 hidden text-accent md:block">
                <RotatingBadge text={m.common.bookAppointment} href={`/${locale}/book`} size={136} className="bg-canvas" />
              </div>
            )}
          </div>
        </div>
      </section>
    );
  } else if (style === "minimal") {
    hero = (
      <section id={section.anchor} className="relative overflow-hidden pb-16 pt-14 text-center md:pt-24">
        <span aria-hidden className="pointer-events-none absolute left-1/2 top-0 size-[700px] -translate-x-1/2 -translate-y-1/3 rounded-full bg-accent opacity-[0.08] blur-[130px]" />
        <div className={cn(container, "relative flex flex-col items-center")}>{copy("default", true)}</div>
        {section.image && (
          <div className={cn(container, "relative mt-20")}>
            <ImageReveal className="aspect-[4/5] sm:aspect-[21/9]">
              <Parallax className="h-full w-full" strength={8}>
                <SmartImage asset={section.image} alt="" sizes="100vw" priority className="img-cover" />
              </Parallax>
            </ImageReveal>
          </div>
        )}
      </section>
    );
  } else {
    hero = (
      <section id={section.anchor} className="relative isolate flex min-h-[680px] flex-col overflow-hidden bg-[#0b0a09] text-white" style={{ height: "100svh" }}>
        {section.image && (
          <Parallax className={cn("absolute inset-0", portrait && "lg:left-auto lg:w-[54%]")} strength={9}>
            <SmartImage
              asset={section.image}
              alt=""
              sizes={portrait ? "(min-width: 1024px) 54vw, 100vw" : "100vw"}
              priority
              className={cn("ken-burns img-cover", portrait ? "object-[50%_30%]" : "object-[70%_35%]")}
            />
            {portrait && <span aria-hidden className="absolute inset-y-0 left-0 hidden w-2/3 bg-gradient-to-r from-[#0b0a09] via-[#0b0a09]/60 to-transparent lg:block" />}
          </Parallax>
        )}
        <div className={cn("absolute inset-0 bg-gradient-to-r from-black/90 via-black/45 to-black/10", portrait && "lg:from-black/30 lg:via-transparent lg:to-transparent")} aria-hidden />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/50" aria-hidden />
        <div className="vignette absolute inset-0" aria-hidden />

        <div className={cn(container, "relative mt-auto grid items-end gap-12 pb-14 pt-40 md:pb-20 lg:grid-cols-[minmax(0,1fr)_380px]")}>
          <div>{copy("light")}</div>
          <Reveal delay={1} y={40} className="hidden lg:block">
            <HeroBookingCard services={featured} className="ml-auto" />
          </Reveal>
        </div>
        <span aria-label={m.home.scroll} role="img" className="absolute bottom-0 left-1/2 hidden h-14 w-px -translate-x-1/2 overflow-hidden bg-white/15 md:block">
          <span className="scroll-line absolute inset-0 bg-accent" />
        </span>
      </section>
    );
  }

  return (
    <>
      {hero}

      {ticker.length > 0 && (
        <div className="border-y border-line bg-canvas py-6 md:py-8">
          <WordTicker items={ticker} />
        </div>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- about */
export function AboutSection({ section, locale, site, index }: Props) {
  return (
    <Section id={section.anchor} background={section.background === "muted" ? "default" : section.background}>
      <div className={cn(container, "grid items-center gap-20 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-24")}>
        <div className="order-2 lg:order-1">
          <SectionHeading eyebrow={section.eyebrow} title={section.title} index={index} />
          <Reveal delay={0.15}>
            <Paragraphs text={section.body} className="mt-10 max-w-xl text-[1.05rem] leading-[1.9] text-muted" />
            <Buttons section={section} locale={locale} />
          </Reveal>
          {section.items.length > 0 && (
            <dl className="mt-16 grid grid-cols-3 border-t border-line">
              {section.items.slice(0, 3).map((item, i) => (
                <Reveal key={item.id} delay={0.1 + i * 0.1} className={cn("pt-8", i > 0 && "border-l border-line pl-5 md:pl-8")}>
                  <dt className="sr-only">{item.title}</dt>
                  <dd>
                    <Counter value={item.value} className="gold-text font-display block text-[clamp(2.2rem,4vw,3.6rem)] leading-none" />
                    <span className="mt-3 block text-[0.72rem] uppercase leading-snug tracking-[0.14em] text-muted uppercase-latin">{item.title}</span>
                  </dd>
                </Reveal>
              ))}
            </dl>
          )}
        </div>
        <div className="relative order-1 pb-16 pl-6 lg:order-2 lg:pl-0">
          <div className="relative">
            <span aria-hidden className="absolute -right-4 -top-4 h-full w-full border border-accent/40 md:-right-6 md:-top-6" />
            <ImageReveal className="relative aspect-[4/5]">
              {section.image && <SmartImage asset={section.image} alt="" sizes="(min-width: 1024px) 42vw, 90vw" className="img-cover" />}
            </ImageReveal>
          </div>
          {section.image_secondary && (
            <ImageReveal delay={0.3} className="absolute -left-2 bottom-0 aspect-square w-[42%] border-[6px] border-canvas md:-left-14">
              <SmartImage asset={section.image_secondary} alt="" sizes="20vw" className="img-cover" />
            </ImageReveal>
          )}
        </div>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------- services */
export function FeaturedServicesSection({ section, m, locale, index }: Props) {
  return (
    <Section id={section.anchor} background={section.background === "muted" ? "default" : section.background}>
      <div className={container}>
        <div className="mb-14 flex flex-col justify-between gap-10 md:mb-20 md:flex-row md:items-end">
          <SectionHeading eyebrow={section.eyebrow || m.home.ourServices} title={section.title} subtitle={section.subtitle} index={index} />
          <ButtonLink href={section.primary_button?.link || "/services"} locale={locale} variant="outline" arrow>
            {section.primary_button?.label || m.home.allServices}
          </ButtonLink>
        </div>
        <ServicesShowcase services={section.data.services ?? []} categories={section.data.categories ?? []} showFilter={false} />
      </div>
    </Section>
  );
}

export function CategoriesSection({ section, m, locale, index }: Props) {
  const cats = section.data.categories ?? [];
  return (
    <Section id={section.anchor} background={section.background}>
      <div className={container}>
        <SectionHeading eyebrow={section.eyebrow} title={section.title} subtitle={section.subtitle} index={index} className="mb-14 md:mb-20" />
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {cats.map((c, i) => (
            <li key={c.id}>
              <Link href={`/${locale}/services#${c.slug}`} className="group relative block aspect-[3/4] overflow-hidden bg-surface">
                <ImageReveal delay={(i % 3) * 0.12} className="absolute inset-0">
                  {c.image && <SmartImage asset={c.image} alt="" sizes="(min-width: 1024px) 33vw, 50vw" className="img-cover grayscale-[60%] transition-[transform,filter] duration-[1.4s] ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-105 group-hover:grayscale-0" />}
                </ImageReveal>
                <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" aria-hidden />
                <span className="absolute inset-x-6 bottom-6 flex items-end justify-between gap-4 text-white">
                  <span>
                    <span className="font-display block text-[0.95rem] italic text-accent">{String(i + 1).padStart(2, "0")}</span>
                    <span className="font-display block text-[2rem] leading-tight">{c.name}</span>
                    {c.services_count ? <span className="mt-1 block text-[0.7rem] uppercase tracking-[0.18em] text-white/60">{plural(locale, c.services_count, m.common.servicesCount)}</span> : null}
                  </span>
                  <ArrowUpRight className="size-6 text-accent transition-transform duration-500 group-hover:rotate-45" aria-hidden />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}

/* ---------------------------------------------------------- specialists */
export function SpecialistCard({ s, locale, m, sizes, delay = 0 }: { s: Specialist; locale: Locale; m: SiteMessages; sizes?: string; delay?: number }) {
  const initials = s.name.split(" ").map((p) => p[0]).slice(0, 2).join("");
  return (
    <Link href={`/${locale}/specialists/${s.slug}`} className="group block">
      <div className="relative">
        <span aria-hidden className="absolute inset-0 translate-x-3 translate-y-3 border border-accent/0 transition-all duration-700 group-hover:border-accent/50" />
        <ImageReveal delay={delay} className="relative aspect-[3/4] bg-surface">
          {s.photo ? (
            <SmartImage asset={s.photo} alt={s.name} sizes={sizes ?? "(min-width: 1024px) 22vw, 70vw"} className="img-cover grayscale transition-[transform,filter] duration-[1.2s] ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-105 group-hover:grayscale-0" />
          ) : (
            <span className="font-display absolute inset-0 flex items-center justify-center text-[4.5rem] text-accent">{initials}</span>
          )}
        </ImageReveal>
      </div>
      <p className="font-display mt-6 text-[1.7rem] leading-tight transition-colors duration-500 group-hover:text-accent">{s.name}</p>
      <p className="mt-1.5 text-[0.7rem] uppercase tracking-[0.18em] text-muted uppercase-latin">{s.title}</p>
      {s.years_experience ? <p className="mt-2 text-[0.82rem] italic text-accent/90 font-display">{plural(locale, s.years_experience, m.common.yearsExperience)}</p> : null}
    </Link>
  );
}

export function SpecialistsSection({ section, m, locale, index }: Props) {
  const list = section.data.specialists ?? [];
  return (
    <Section id={section.anchor} background={section.background === "muted" ? "default" : section.background}>
      <div className={container}>
        <div className="mb-16 flex flex-col justify-between gap-10 md:mb-24 md:flex-row md:items-end">
          <SectionHeading eyebrow={section.eyebrow || m.home.meetTeam} title={section.title} subtitle={section.subtitle} index={index} />
          <ButtonLink href="/specialists" locale={locale} variant="outline" arrow>{m.common.viewAll}</ButtonLink>
        </div>
        <ul className={cn("no-scrollbar -mx-5 flex snap-x snap-mandatory gap-6 overflow-x-auto px-5 pb-4 md:mx-0 md:grid md:gap-8 md:overflow-visible md:px-0", list.length >= 5 ? "md:grid-cols-3 lg:grid-cols-5" : list.length === 4 ? "md:grid-cols-4" : "md:grid-cols-3")}>
          {list.map((s, i) => (
            <li key={s.id} className="w-[72%] shrink-0 snap-start sm:w-[44%] md:w-auto">
              <SpecialistCard s={s} locale={locale} m={m} delay={i * 0.08} />
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}

/* -------------------------------------------------------------- gallery */
export function GallerySection({ section, m, locale, index }: Props) {
  const all = section.data.images ?? [];
  // One large tile + 4 or 8 small ones fills the grid exactly (2 or 4 columns).
  const images = all.slice(0, all.length >= 9 ? 9 : all.length >= 5 ? 5 : all.length);
  return (
    <Section id={section.anchor} background={section.background === "muted" ? "default" : section.background}>
      <div className={container}>
        <div className="mb-12 flex flex-col justify-between gap-8 md:mb-16 md:flex-row md:items-end">
          <SectionHeading eyebrow={section.eyebrow} title={section.title} subtitle={section.subtitle} index={index} />
          <ButtonLink href={section.primary_button?.link || "/gallery"} locale={locale} variant="outline" arrow>{section.primary_button?.label || m.home.openGallery}</ButtonLink>
        </div>
        <ul className="grid auto-rows-[160px] grid-cols-2 gap-3 sm:auto-rows-[200px] md:auto-rows-[230px] md:grid-cols-4 md:gap-4">
          {images.map((g, i) => (
            <li key={g.id} className={cn(i === 0 && "col-span-2 row-span-2")}>
              <Link href={`/${locale}/gallery`} className="group relative block h-full overflow-hidden bg-surface" aria-label={g.caption || m.home.openGallery}>
                <ImageReveal delay={(i % 4) * 0.08} className="h-full w-full">
                  <SmartImage
                    asset={g.image}
                    alt={g.caption}
                    sizes={i === 0 ? "(min-width: 768px) 50vw, 100vw" : "(min-width: 768px) 25vw, 50vw"}
                    className="img-cover transition-transform duration-[1.2s] ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-105"
                  />
                </ImageReveal>
                {g.caption && (
                  <span className="absolute inset-x-0 bottom-0 hidden bg-gradient-to-t from-black/75 to-transparent px-4 pb-3 pt-10 text-[0.7rem] uppercase tracking-[0.14em] text-white opacity-0 transition-opacity duration-500 group-hover:opacity-100 md:block">
                    {g.caption}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}

/* --------------------------------------------------------------- offers */
export function OffersList({ offers, m, locale }: { offers: NonNullable<HomeSection["data"]["offers"]>; m: SiteMessages; locale: Locale }) {
  // A lone offer is laid out side by side instead of as one oversized card.
  const single = offers.length === 1;
  return (
    <ul className={cn("grid gap-6", offers.length > 1 && "md:grid-cols-2", offers.length > 2 && "xl:grid-cols-3")}>
      {offers.map((o, i) => (
        <Reveal as="li" key={o.id} delay={(i % 3) * 0.1} className={cn("group relative flex flex-col border border-line bg-surface/60 transition-colors duration-700 hover:border-accent/50", single && "md:flex-row")}>
          <div className={cn("relative aspect-[4/3] overflow-hidden", single && "md:aspect-auto md:min-h-[360px] md:w-1/2")}>
            {o.image && <SmartImage asset={o.image} alt="" sizes="(min-width: 1280px) 33vw, (min-width: 768px) 50vw, 100vw" className="img-cover transition-transform duration-[1.6s] ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-110" />}
            <span className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" aria-hidden />
            {o.badge && <span className="gold-text font-display absolute bottom-4 left-6 text-[3.6rem] italic leading-none">{o.badge}</span>}
          </div>
          <div className={cn("flex flex-1 flex-col p-7", single && "md:justify-center md:p-12")}>
            <p className="text-[0.66rem] font-semibold uppercase tracking-[0.22em] text-accent">
              {o.ends_on ? fmt(m.offers.validUntil, { date: formatDate(locale, o.ends_on, { day: "numeric", month: "long" }) }) : m.offers.ongoing}
            </p>
            <h3 className="font-display mt-4 text-[2rem] leading-tight text-balance">{o.title}</h3>
            <p className="mt-4 flex-1 text-[0.95rem] leading-relaxed text-muted">{o.description}</p>
            {o.services.length > 0 && (
              <p className="mt-5 text-[0.8rem] text-faint">
                {m.offers.appliesTo}:{" "}
                {o.services.map((s, k) => (
                  <span key={s.id}>{k > 0 && ", "}<Link href={`/${locale}/services/${s.slug}`} className="underline decoration-accent/40 underline-offset-4 hover:text-accent">{s.name}</Link></span>
                ))}
              </p>
            )}
            <ButtonLink href={o.services.length === 1 ? `/book?service=${o.services[0].id}` : "/book"} locale={locale} variant="text" className="mt-8 self-start text-accent" arrow>{m.common.bookNow}</ButtonLink>
          </div>
        </Reveal>
      ))}
    </ul>
  );
}

export function OffersSection({ section, m, locale, index }: Props) {
  return (
    <Section id={section.anchor} background={section.background === "muted" ? "default" : section.background}>
      <div className={container}>
        <SectionHeading eyebrow={section.eyebrow} title={section.title} subtitle={section.subtitle} index={index} className="mb-14 md:mb-20" />
        <OffersList offers={section.data.offers ?? []} m={m} locale={locale} />
      </div>
    </Section>
  );
}

/* --------------------------------------------------------- testimonials */
export function TestimonialsSection({ section }: Props) {
  return (
    <Section id={section.anchor} background="default" className="border-y border-line">
      <div className={cn(container, "relative")}>
        {section.eyebrow && <div className="mb-10 flex justify-center"><Eyebrow>{section.eyebrow}</Eyebrow></div>}
        <TestimonialCarousel items={section.data.testimonials ?? []} />
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------- features */
export function FeaturesSection({ section, index }: Props) {
  return (
    <Section id={section.anchor} background={section.background === "muted" ? "default" : section.background}>
      <div className={container}>
        <SectionHeading eyebrow={section.eyebrow} title={section.title} subtitle={section.subtitle} index={index} className="mb-16 md:mb-24" />
        <ul className="grid border-t border-line md:grid-cols-3">
          {section.items.map((item, i) => (
            <Reveal as="li" key={item.id} delay={i * 0.12} className={cn("group py-10 md:px-10 md:py-14", i > 0 && "border-t border-line md:border-l md:border-t-0", i === 0 && "md:pl-0")}>
              <span className="gold-text font-display block text-[3.4rem] italic leading-none">{ROMAN[i] ?? i + 1}</span>
              <h3 className="font-display mt-8 text-[1.9rem] leading-tight">{item.title}</h3>
              <p className="mt-4 max-w-sm leading-relaxed text-muted">{item.text}</p>
              <span aria-hidden className="mt-8 block h-px w-12 bg-accent transition-all duration-700 group-hover:w-24" />
            </Reveal>
          ))}
        </ul>
      </div>
    </Section>
  );
}

/* ---------------------------------------------------------- booking cta */
export function BookingCtaSection({ section, m, locale, site }: Props) {
  if (!site.booking.enabled) return null;
  const title = section.title || m.common.bookAppointment;
  return (
    <section id={section.anchor} className="relative isolate flex min-h-[86vh] items-center overflow-hidden bg-black text-white">
      {section.image && (
        <Parallax className="absolute inset-0" strength={14}>
          <SmartImage asset={section.image} alt="" sizes="100vw" className="img-cover" />
        </Parallax>
      )}
      <div className="absolute inset-0 bg-black/60" aria-hidden />
      <div className="vignette absolute inset-0" aria-hidden />
      <div className={cn(container, "relative flex flex-col items-center py-28 text-center")}>
        {section.eyebrow && <Reveal><Eyebrow tone="light" className="mb-8">{section.eyebrow}</Eyebrow></Reveal>}
        <RevealTitle text={title} className="font-display text-display-xl max-w-5xl text-balance" />
        {section.subtitle && <Reveal delay={0.4}><p className="mx-auto mt-8 max-w-xl text-[1.05rem] leading-relaxed text-white/75">{section.subtitle}</p></Reveal>}
        <Reveal delay={0.55} className="mt-12 flex flex-col items-center gap-6 sm:flex-row sm:gap-10">
          <ButtonLink href={section.primary_button?.link || "/book"} locale={locale} arrow>{section.primary_button?.label || m.common.bookNow}</ButtonLink>
          {site.contact.phone && (
            <a href={telHref(site.contact.phone)} className="flex items-center gap-3 text-[0.8rem] uppercase tracking-[0.2em] text-white/80 hover:text-accent">
              <Phone className="size-4" aria-hidden />{site.contact.phone}
            </a>
          )}
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ faq */
export function FaqList({ items }: { items: NonNullable<HomeSection["data"]["faq"]> }) {
  return (
    <div className="border-t border-line">
      {items.map((f, i) => (
        <details key={f.id} className="group border-b border-line">
          <summary className="flex cursor-pointer list-none items-start gap-6 py-7 text-left [&::-webkit-details-marker]:hidden">
            <span className="font-display mt-1 w-8 shrink-0 text-[0.95rem] italic text-accent">{String(i + 1).padStart(2, "0")}</span>
            <span className="font-display flex-1 text-[1.5rem] leading-snug transition-colors group-hover:text-accent">{f.question}</span>
            <span className="relative mt-2 flex size-8 shrink-0 items-center justify-center rounded-full border border-accent/50 text-accent transition-transform duration-500 group-open:rotate-45" aria-hidden>
              <span className="absolute h-px w-3 bg-current" />
              <span className="absolute h-3 w-px bg-current" />
            </span>
          </summary>
          <p className="max-w-2xl pb-8 pl-14 leading-relaxed text-muted">{f.answer}</p>
        </details>
      ))}
    </div>
  );
}

export function FaqSection({ section, index }: Props) {
  return (
    <Section id={section.anchor} background={section.background === "muted" ? "default" : section.background}>
      <div className={cn(container, "grid gap-14 lg:grid-cols-[0.8fr_1.2fr] lg:gap-24")}>
        <SectionHeading eyebrow={section.eyebrow} title={section.title} subtitle={section.subtitle} index={index} className="lg:sticky lg:top-32 lg:self-start" />
        <Reveal delay={0.1}><FaqList items={section.data.faq ?? []} /></Reveal>
      </div>
    </Section>
  );
}

/* -------------------------------------------------------------- contact */
export function MapEmbed({ site, title }: { site: Site; title: string }) {
  const { latitude, longitude, address, city } = site.contact;
  const q = latitude && longitude ? `${latitude},${longitude}` : encodeURIComponent([address, city].filter(Boolean).join(", "));
  if (!q) return null;
  const dark = isDark(site.brand.colors.background);
  return (
    <iframe
      title={title}
      src={`https://www.google.com/maps?q=${q}&z=15&output=embed`}
      loading="lazy"
      referrerPolicy="no-referrer-when-downgrade"
      className="h-full min-h-[420px] w-full border-0"
      style={{ filter: dark ? "invert(92%) hue-rotate(180deg) grayscale(0.55) contrast(0.92) brightness(0.95)" : "grayscale(0.5)" }}
    />
  );
}

export function ContactDetails({ site, m, locale }: { site: Site; m: SiteMessages; locale: Locale }) {
  const address = [site.contact.address, site.contact.city].filter(Boolean).join(", ");
  return (
    <div className="space-y-10">
      {address && (
        <div>
          <h3 className="eyebrow mb-4 text-accent">{m.contact.address}</h3>
          <p className="font-display text-[1.7rem] leading-snug">{address}</p>
          <a href={mapsHref(site.contact.latitude, site.contact.longitude, site.contact.google_maps_url, address)} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-2 border-b border-accent/50 pb-1 text-[0.72rem] uppercase tracking-[0.2em] text-accent hover:border-accent">
            {m.contact.directions}<ArrowUpRight className="size-4" aria-hidden />
          </a>
        </div>
      )}
      <div>
        <h3 className="eyebrow mb-4 text-accent">{m.contact.hours}</h3>
        <dl className="space-y-2.5 text-[0.95rem]">
          {groupHours(site, locale).map((g) => (
            <div key={g.label} className="flex items-baseline gap-3">
              <dt className="text-muted">{g.label}</dt>
              <span aria-hidden className="flex-1 border-b border-dotted border-line" />
              <dd className="tabular-nums">{g.value ?? m.footer.closed}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        {site.contact.phone && (
          <div>
            <h3 className="eyebrow mb-3 text-accent">{m.contact.phone}</h3>
            <a href={telHref(site.contact.phone)} className="block text-[1.05rem] hover:text-accent">{site.contact.phone}</a>
            {site.contact.phone_secondary && <a href={telHref(site.contact.phone_secondary)} className="block text-[1.05rem] hover:text-accent">{site.contact.phone_secondary}</a>}
            {site.contact.whatsapp && <a href={whatsappHref(site.contact.whatsapp)} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-[0.8rem] text-accent underline underline-offset-4">{m.contact.writeWhatsapp}</a>}
          </div>
        )}
        {site.contact.email && (
          <div>
            <h3 className="eyebrow mb-3 text-accent">{m.contact.email}</h3>
            <a href={`mailto:${site.contact.email}`} className="break-all text-[1.05rem] hover:text-accent">{site.contact.email}</a>
          </div>
        )}
      </div>
      <SocialLinks site={site} />
    </div>
  );
}

export function ContactSection({ section, site, m, locale, index }: Props) {
  return (
    <Section id={section.anchor} background={section.background === "muted" ? "default" : section.background}>
      <div className={cn(container, "grid gap-16 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-20")}>
        <div>
          <SectionHeading eyebrow={section.eyebrow} title={section.title || m.home.findUs} subtitle={section.subtitle} index={index} className="mb-12" />
          <Reveal delay={0.1}><ContactDetails site={site} m={m} locale={locale} /></Reveal>
        </div>
        <ImageReveal className="relative min-h-[460px] border border-line bg-surface">
          <MapEmbed site={site} title={m.contact.mapTitle} />
        </ImageReveal>
      </div>
    </Section>
  );
}

/* ----------------------------------------------------------------- text */
export function TextSection({ section, locale, index }: Props) {
  return (
    <Section id={section.anchor} background={section.background}>
      <div className={cn(container, "max-w-4xl text-center")}>
        <SectionHeading eyebrow={section.eyebrow} title={section.title} subtitle={section.subtitle} index={index} align="center" />
        <Reveal delay={0.1}>
          <Paragraphs text={section.body} className="mt-10 text-[1.1rem] leading-[1.9] text-muted" />
          <div className="flex justify-center"><Buttons section={section} locale={locale} /></div>
        </Reveal>
      </div>
    </Section>
  );
}

/** Gallery page grid (non-home) re-exported for pages. */
export { GalleryGrid, Rich };

export const SECTION_COMPONENTS: Record<HomeSection["kind"], (p: Props) => React.ReactNode> = {
  hero: HeroSection,
  about: AboutSection,
  featured_services: FeaturedServicesSection,
  categories: CategoriesSection,
  specialists: SpecialistsSection,
  gallery: GallerySection,
  offers: OffersSection,
  testimonials: TestimonialsSection,
  features: FeaturesSection,
  booking_cta: BookingCtaSection,
  faq: FaqSection,
  contact: ContactSection,
  text: TextSection,
};
