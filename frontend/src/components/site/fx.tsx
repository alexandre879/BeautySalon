"use client";

import { motion, useInView, useReducedMotion, useScroll, useTransform } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";

import { cn } from "@/lib/cn";

const ease = [0.22, 1, 0.36, 1] as const;

/* ------------------------------------------------------------- rich text */
/** Split "Quiet luxury for your *hair & skin*" into plain and highlighted runs. */
export function richParts(text: string): { text: string; em: boolean }[] {
  const parts: { text: string; em: boolean }[] = [];
  const re = /\*([^*]+)\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index), em: false });
    parts.push({ text: m[1], em: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), em: false });
  return parts;
}

export function stripStars(text: string): string {
  return text.replace(/\*([^*]+)\*/g, "$1");
}

/** Headline that reveals word by word; *words* render in gold italic. */
export function RevealTitle({
  text, as: Tag = "h2", className, delay = 0, once = true,
}: {
  text: string;
  as?: "h1" | "h2" | "h3" | "p";
  className?: string;
  delay?: number;
  once?: boolean;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  const inView = useInView(ref, { once, margin: "0px 0px -10% 0px" });
  const reduce = useReducedMotion();
  let i = 0;
  return (
    <Tag ref={ref} className={className} aria-label={stripStars(text)}>
      {richParts(text).map((part, p) => (
        <Fragment key={p}>
          {part.text.split(/(\s+)/).map((word, w) => {
            if (!word.trim()) return <Fragment key={`${p}-${w}`}>{word}</Fragment>;
            const index = i++;
            return (
              <span key={`${p}-${w}`} aria-hidden className="inline-block overflow-hidden pb-[0.12em] align-bottom -mb-[0.12em]">
                <motion.span
                  className={cn("inline-block", part.em && "gold-text gold-shimmer italic")}
                  initial={reduce ? false : { y: "110%", rotate: 3 }}
                  animate={inView || reduce ? { y: "0%", rotate: 0 } : undefined}
                  transition={{ duration: 1.1, delay: delay + index * 0.055, ease }}
                >
                  {word}
                </motion.span>
              </span>
            );
          })}
        </Fragment>
      ))}
    </Tag>
  );
}

/** Static rich text (server-safe usage inside client trees). */
export function Rich({ text, className }: { text: string; className?: string }) {
  return (
    <span className={className}>
      {richParts(text).map((p, i) => (p.em ? <em key={i} className="gold-text italic">{p.text}</em> : <Fragment key={i}>{p.text}</Fragment>))}
    </span>
  );
}

/* ---------------------------------------------------------- image reveal */
/** Image container that wipes in from the bottom and settles from a slight zoom. */
export function ImageReveal({ children, className, delay = 0, direction = "up" }: { children: ReactNode; className?: string; delay?: number; direction?: "up" | "left" }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -8% 0px" });
  const reduce = useReducedMotion();
  const hidden = direction === "up" ? "inset(100% 0% 0% 0%)" : "inset(0% 100% 0% 0%)";
  return (
    <motion.div
      ref={ref}
      className={cn("overflow-hidden", className)}
      initial={reduce ? false : { clipPath: hidden }}
      animate={inView || reduce ? { clipPath: "inset(0% 0% 0% 0%)" } : undefined}
      transition={{ duration: 1.4, delay, ease }}
    >
      <motion.div
        className="h-full w-full"
        initial={reduce ? false : { scale: 1.25 }}
        animate={inView || reduce ? { scale: 1 } : undefined}
        transition={{ duration: 1.8, delay, ease }}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}

/** Vertical parallax drift for a child (usually an image) inside an overflow-hidden frame. */
export function Parallax({ children, className, strength = 12 }: { children: ReactNode; className?: string; strength?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [`-${strength}%`, `${strength}%`]);
  // Callers may position the frame themselves (e.g. "absolute inset-0"); `cn` does not dedupe
  // conflicting utilities, so only fall back to `relative` when no position is given.
  const positioned = /(^|\s)(absolute|fixed|sticky)(\s|$)/.test(className ?? "");
  return (
    <div ref={ref} className={cn("overflow-hidden", !positioned && "relative", className)}>
      <motion.div className="absolute inset-[-14%_0]" style={reduce ? undefined : { y }}>
        {children}
      </motion.div>
    </div>
  );
}

/* ---------------------------------------------------------------- marquee */
export function Marquee({ items, className, reverse, speed = 45, renderItem }: { items: string[]; className?: string; reverse?: boolean; speed?: number; renderItem?: (item: string, i: number) => ReactNode }) {
  if (!items.length) return null;
  const row = [...items, ...items, ...items];
  return (
    <div className={cn("marquee relative overflow-hidden", className)} aria-hidden>
      <div className={cn("marquee-track flex w-max", reverse && "marquee-reverse")} style={{ ["--marquee-duration" as string]: `${speed}s` }}>
        {[0, 1].map((copy) => (
          <div key={copy} className="flex shrink-0 items-center">
            {row.map((item, i) => (
              <Fragment key={`${copy}-${i}`}>{renderItem ? renderItem(item, i) : <span className="px-8">{item}</span>}</Fragment>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Large display-type ribbon alternating gold and outlined words, separated by diamonds. */
export function WordTicker({ items, speed = 55, className }: { items: string[]; speed?: number; className?: string }) {
  return (
    <Marquee
      items={items}
      speed={speed}
      className={className}
      renderItem={(item, i) => (
        <span className="flex items-center">
          <span className={cn("font-display px-8 text-[2rem] italic leading-[1.15] md:text-[3.2rem]", i % 2 ? "outline-text" : "gold-text")}>{item}</span>
          <span className="size-2 rotate-45 bg-accent/70" />
        </span>
      )}
    />
  );
}

/* ---------------------------------------------------------------- counter */
export function Counter({ value, className }: { value: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const match = value.match(/^(\D*)([\d\s.,]+)(.*)$/);
  const target = match ? Number(match[2].replace(/[\s,]/g, "")) : NaN;
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (!inView || reduce || !match || Number.isNaN(target)) return;
    const start = performance.now();
    const dur = 1800;
    let raf = 0;
    const group = match[2].includes(" ") ? " " : match[2].includes(",") ? "," : "";
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 4);
      const n = Math.round(target * eased);
      const formatted = group ? n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, group) : String(n);
      setShown(`${match[1]}${formatted}${match[3]}`);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView]);
  return <span ref={ref} className={className}>{shown}</span>;
}

/* ----------------------------------------------------------- rotating badge */
export function RotatingBadge({ text, href, size = 132, className }: { text: string; href: string; size?: number; className?: string }) {
  const id = `rb-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  // Repeat the text until it roughly fills the ring, then let textLength distribute it evenly.
  const unit = `${text.trim()} · `;
  const label = unit.repeat(Math.max(1, Math.min(4, Math.round(30 / unit.length))));
  return (
    <Link href={href} aria-label={text} className={cn("group relative inline-flex items-center justify-center rounded-full", className)} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="spin-slow absolute inset-0 h-full w-full" aria-hidden>
        <defs>
          <path id={id} d="M50,50 m-38,0 a38,38 0 1,1 76,0 a38,38 0 1,1 -76,0" />
        </defs>
        <text className="fill-current text-[9.2px] uppercase" style={{ fontFamily: "var(--font-body-stack)" }}>
          <textPath href={`#${id}`} startOffset="0" textLength={236} lengthAdjust="spacing">{label}</textPath>
        </text>
      </svg>
      <span className="pill-primary relative flex size-[46%] items-center justify-center rounded-full transition-transform duration-500 group-hover:scale-110">
        <ArrowUpRight className="size-5 transition-transform duration-500 group-hover:rotate-45" aria-hidden />
      </span>
    </Link>
  );
}

/* ---------------------------------------------------------- floating book */
export function FloatingBook({ href, label }: { href: string; label: string }) {
  const pathname = usePathname();
  const [show, setShow] = useState(false);
  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > window.innerHeight * 0.8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  if (/\/(book|booking)(\/|$)/.test(pathname)) return null;
  return (
    <motion.div
      // Small-screen only: from `sm` up the header itself carries a Book button.
      className="fixed bottom-4 right-4 z-40 sm:hidden"
      initial={false}
      animate={show ? { opacity: 1, y: 0 } : { opacity: 0, y: 24 }}
      transition={{ duration: 0.4, ease }}
      style={{ pointerEvents: show ? "auto" : "none" }}
    >
      <Link
        href={href}
        className="pill-primary flex h-12 items-center gap-2 rounded-full px-5 text-[0.72rem] font-semibold uppercase tracking-[0.16em] uppercase-latin shadow-[0_12px_30px_-10px_rgb(0_0_0/0.6)]"
      >
        {label}
        <ArrowUpRight className="size-4" aria-hidden />
      </Link>
    </motion.div>
  );
}
