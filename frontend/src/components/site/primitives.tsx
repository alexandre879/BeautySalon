import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import type { Locale } from "@/i18n/config";
import { formatMoney, fromPrice } from "@/i18n/format";
import type { SiteMessages } from "@/i18n/messages/types";
import { cn } from "@/lib/cn";
import { isExternal, localizeHref } from "@/lib/links";
import type { HomeSection, PublicService } from "@/lib/types";

import { RevealTitle } from "./fx";
import Reveal from "./Reveal";

export const container = "mx-auto w-full max-w-[1400px] px-5 md:px-10";

/** Section wrapper: vertical rhythm + background tone. */
export function Section({
  id, background = "default", className, children, label,
}: {
  id?: string;
  background?: HomeSection["background"];
  className?: string;
  children: React.ReactNode;
  label?: string;
}) {
  const tone = {
    default: "",
    muted: "bg-surface",
    dark: "bg-[color-mix(in_oklab,var(--brand-bg)_70%,#000)]",
    accent: "bg-accent text-on-primary",
  }[background];
  return (
    <section id={id} aria-label={label} className={cn("relative scroll-mt-24 overflow-hidden py-20 md:py-24", tone, className)}>
      <div className="relative">{children}</div>
    </section>
  );
}

export function Eyebrow({ children, index, tone = "default", className }: { children: React.ReactNode; index?: number; tone?: "default" | "light"; className?: string }) {
  return (
    <p className={cn("eyebrow inline-flex items-center gap-3", tone === "light" ? "text-white/80" : "text-accent", className)}>
      {index !== undefined && <span className="font-display text-[1rem] tracking-normal normal-case italic">{String(index).padStart(2, "0")}</span>}
      <span aria-hidden className="h-px w-10 bg-current opacity-60" />
      {children}
    </p>
  );
}

export function SectionHeading({
  eyebrow, title, subtitle, align = "left", className, as = "h2", index,
}: {
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  align?: "left" | "center";
  className?: string;
  as?: "h1" | "h2";
  index?: number;
}) {
  if (!eyebrow && !title && !subtitle) return null;
  return (
    <div className={cn(align === "center" && "mx-auto flex flex-col items-center text-center", "max-w-4xl", className)}>
      {eyebrow && <Reveal><Eyebrow index={index} className="mb-7">{eyebrow}</Eyebrow></Reveal>}
      {title && <RevealTitle as={as} text={title} className="font-display text-display-lg text-balance" />}
      {subtitle && (
        <Reveal delay={0.2}>
          <p className={cn("mt-7 max-w-xl text-[1.05rem] leading-relaxed text-muted text-pretty", align === "center" && "mx-auto")}>{subtitle}</p>
        </Reveal>
      )}
    </div>
  );
}

export function ButtonLink({
  href, locale, children, variant = "primary", tone = "default", className, arrow,
}: {
  href: string;
  locale: string;
  children: React.ReactNode;
  variant?: "primary" | "outline" | "glass" | "text";
  tone?: "default" | "light";
  className?: string;
  arrow?: boolean;
}) {
  const external = isExternal(href);
  const target = external ? href : localizeHref(href, locale);
  const styles = {
    primary: "pill-primary",
    outline: tone === "light" ? "border border-white/45 text-white hover:bg-white hover:text-[#16130f]" : "pill-outline",
    glass: tone === "light" ? "glass-dark" : "pill-outline",
    text: "!h-auto !px-0 !rounded-none border-b border-accent/50 pb-1.5 hover:border-accent",
  }[variant];
  return (
    <Link
      href={target}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}

      className={cn(
        "group inline-flex h-[56px] items-center justify-center gap-3 rounded-full px-8 text-[0.74rem] font-semibold uppercase tracking-[0.2em] uppercase-latin transition-all duration-500",
        styles,
        className,
      )}
    >
      {children}
      {arrow && <ArrowUpRight className="size-4 transition-transform duration-500 group-hover:rotate-45" aria-hidden />}
    </Link>
  );
}

export function Paragraphs({ text, className }: { text: string; className?: string }) {
  if (!text) return null;
  return (
    <div className={cn("space-y-5", className)}>
      {text.split(/\n{2,}/).map((p, i) => (
        <p key={i} className="whitespace-pre-line text-pretty">{p}</p>
      ))}
    </div>
  );
}

export function priceText(service: PublicService, locale: Locale, currency: string, m: SiteMessages) {
  if (service.final_price === null) return { current: "", original: "" };
  const current = formatMoney(locale, service.final_price, currency);
  const label = service.price_is_from ? fromPrice(locale, current, m.common.from) : current;
  return {
    current: label,
    original: service.discounted && service.price ? formatMoney(locale, service.price, currency) : "",
  };
}

/** Cinematic page header for inner pages. */
export function PageHero({ eyebrow, title, intro }: { eyebrow?: string; title: string; intro?: string }) {
  return (
    <header className="relative overflow-hidden pb-12 pt-16 md:pb-16 md:pt-24">
      <div className={cn(container, "relative")}>
        {eyebrow && <Reveal><Eyebrow className="mb-7">{eyebrow}</Eyebrow></Reveal>}
        <RevealTitle as="h1" text={title} className="font-display text-display-xl max-w-5xl text-balance" />
        {intro && (
          <Reveal delay={0.25}>
            <p className="mt-8 max-w-2xl text-[1.08rem] leading-relaxed text-muted text-pretty">{intro}</p>
          </Reveal>
        )}
        <div aria-hidden className="mt-14 h-px w-full bg-gradient-to-r from-accent/60 via-line to-transparent" />
      </div>
    </header>
  );
}
