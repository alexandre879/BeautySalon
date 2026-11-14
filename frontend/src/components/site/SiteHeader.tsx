"use client";

import { AnimatePresence, motion } from "motion/react";
import { Phone } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useSiteI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";
import { isExternal, localizeHref, telHref } from "@/lib/links";

import SmartImage from "../ui/SmartImage";
import LanguageSwitcher from "./LanguageSwitcher";
import { useSite } from "./SiteContext";

const ease = [0.22, 1, 0.36, 1] as const;

/** Cinematic header: centred wordmark, gold hairline, smoked glass on scroll. */
export default function SiteHeader({ overlay }: { overlay: boolean }) {
  const site = useSite();
  const { m, locale } = useSiteI18n();
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    setTimeout(() => menuRef.current?.querySelector<HTMLElement>("a")?.focus(), 80);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const links = site.navigation.header.length
    ? site.navigation.header.map((n) => ({ label: n.label, href: localizeHref(n.link, locale), external: n.new_tab || isExternal(n.link) }))
    : [
        { label: m.nav.services, href: `/${locale}/services`, external: false },
        { label: m.nav.specialists, href: `/${locale}/specialists`, external: false },
        { label: m.nav.gallery, href: `/${locale}/gallery`, external: false },
        { label: m.nav.contact, href: `/${locale}/contact`, external: false },
      ];
  const onImage = overlay && !scrolled && !open;
  const logo = onImage && site.brand.logo_light ? site.brand.logo_light : site.brand.logo;

  const NavLink = ({ link }: { link: (typeof links)[number] }) => {
    const active = !link.external && (pathname === link.href || pathname.startsWith(`${link.href}/`));
    return (
      <Link
        href={link.href}
        target={link.external ? "_blank" : undefined}
        rel={link.external ? "noopener noreferrer" : undefined}
        aria-current={active ? "page" : undefined}
        className="group relative whitespace-nowrap py-2 text-[0.72rem] font-medium uppercase tracking-[0.16em] uppercase-latin"
      >
        {link.label}
        <span className={cn("absolute -bottom-0.5 left-0 h-px w-full origin-left bg-accent transition-transform duration-500", active ? "scale-x-100" : "scale-x-0 group-hover:scale-x-100")} />
      </Link>
    );
  };

  return (
    <>
      <header
        className={cn(
          "sticky top-0 z-40 transition-[background-color,backdrop-filter,color] duration-700",
          overlay && "-mb-[72px] md:-mb-[88px]",
          scrolled && !open ? "bg-canvas/80 backdrop-blur-xl" : "bg-transparent",
          onImage ? "text-white" : "text-ink",
        )}
      >
        {/* Conventional layout: brand left, navigation + actions right. */}
        <div className="mx-auto flex h-[72px] max-w-[1400px] items-center justify-between gap-6 px-5 md:h-[88px] md:px-10">
          <Link href={`/${locale}`} className="min-w-0 shrink" aria-label={site.brand.name}>
            {logo ? (
              <SmartImage asset={logo} alt={site.brand.name} sizes="220px" placeholder={false} priority className="h-9 w-auto object-contain md:h-10" />
            ) : (
              <span className="keep-case font-display block truncate text-[1.4rem] leading-none tracking-[0.03em] md:text-[1.7rem]">{site.brand.name}</span>
            )}
          </Link>

          <div className="flex shrink-0 items-center gap-7">
            <nav aria-label={m.nav.menu} className="hidden items-center gap-7 xl:flex">
              {links.map((l) => <NavLink key={l.href + l.label} link={l} />)}
            </nav>
            <div className="hidden sm:block">
              <LanguageSwitcher languages={site.languages} current={locale} label={m.nav.language} tone={onImage ? "light" : "default"} />
            </div>
            {site.booking.enabled && (
              <Link href={`/${locale}/book`} className="pill-primary hidden h-11 items-center rounded-full px-6 text-[0.72rem] font-semibold uppercase tracking-[0.18em] uppercase-latin sm:inline-flex">
                {m.nav.book}
              </Link>
            )}
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="-mr-2 flex size-11 items-center justify-center xl:hidden"
              aria-expanded={open}
              aria-controls="mobile-menu"
              aria-label={open ? m.nav.closeMenu : m.nav.menu}
            >
              <span className="flex w-6 flex-col items-end gap-[7px]" aria-hidden>
                <span className={cn("h-px w-full bg-current transition-transform duration-500", open && "translate-y-[4px] rotate-45")} />
                <span className={cn("h-px w-2/3 bg-current transition-all duration-500", open && "w-full -translate-y-[4px] -rotate-45")} />
              </span>
            </button>
          </div>
        </div>
        <div className={cn("h-px bg-line transition-opacity duration-700", scrolled ? "opacity-100" : "opacity-0")} />
      </header>

      <AnimatePresence>
        {open && (
          <motion.div
            id="mobile-menu"
            ref={menuRef}
            role="dialog"
            aria-modal="true"
            aria-label={m.nav.menu}
            initial={{ clipPath: "inset(0 0 100% 0)" }}
            animate={{ clipPath: "inset(0 0 0% 0)" }}
            exit={{ clipPath: "inset(0 0 100% 0)" }}
            transition={{ duration: 0.7, ease }}
            className="fixed inset-0 z-30 flex flex-col bg-canvas px-6 pb-8 pt-28 text-ink"
          >
            <nav className="flex flex-col">
              {[{ label: m.nav.home, href: `/${locale}`, external: false }, ...links].map((link, i) => (
                <motion.div key={link.href + link.label} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 + i * 0.06, duration: 0.7, ease }} className="border-b border-line">
                  <Link href={link.href} target={link.external ? "_blank" : undefined} className="flex items-baseline gap-4 py-4">
                    <span className="w-7 text-[0.7rem] tabular-nums text-accent">{String(i + 1).padStart(2, "0")}</span>
                    <span className="font-display text-[2.2rem] leading-none">{link.label}</span>
                  </Link>
                </motion.div>
              ))}
            </nav>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} className="mt-auto space-y-6">
              {site.booking.enabled && (
                <Link href={`/${locale}/book`} className="pill-primary flex h-14 items-center justify-center rounded-full text-[0.8rem] font-semibold uppercase tracking-[0.2em] uppercase-latin">
                  {m.common.bookAppointment}
                </Link>
              )}
              <div className="flex items-center justify-between text-sm text-muted">
                {site.contact.phone ? <a href={telHref(site.contact.phone)} className="flex items-center gap-2"><Phone className="size-4" aria-hidden />{site.contact.phone}</a> : <span />}
                <LanguageSwitcher languages={site.languages} current={locale} label={m.nav.language} variant="inline" />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
