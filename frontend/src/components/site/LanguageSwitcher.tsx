"use client";

import { Check, ChevronDown } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { isLocale, localeNames, localeShort, type Locale } from "@/i18n/config";
import { cn } from "@/lib/cn";

export function switchLocalePath(pathname: string, target: string): string {
  const parts = pathname.split("/");
  if (isLocale(parts[1])) parts[1] = target;
  else parts.splice(1, 0, target);
  return parts.join("/") || `/${target}`;
}

export default function LanguageSwitcher({
  languages,
  current,
  label,
  tone = "default",
  variant = "dropdown",
}: {
  languages: string[];
  current: Locale;
  label: string;
  tone?: "default" | "light";
  variant?: "dropdown" | "inline";
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const options = languages.filter(isLocale) as Locale[];
  if (options.length < 2) return null;
  const hrefFor = (code: string) => {
    const search = typeof window !== "undefined" ? window.location.search : "";
    return switchLocalePath(pathname, code) + search;
  };

  if (variant === "inline") {
    return (
      <nav aria-label={label} className="flex items-center gap-4 text-sm">
        {options.map((code) => (
          <a
            key={code}
            href={hrefFor(code)}
            hrefLang={code}
            lang={code}
            aria-current={code === current ? "true" : undefined}
            className={cn("transition-opacity", code === current ? "font-semibold opacity-100" : "opacity-60 hover:opacity-100")}
          >
            {localeNames[code]}
          </a>
        ))}
      </nav>
    );
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${localeNames[current]}`}
        className={cn(
          "flex h-10 items-center gap-1 rounded-full px-3 text-[0.8rem] font-medium tracking-wide transition-colors hover:bg-current/10",
          tone === "light" ? "text-white" : "text-ink",
        )}
      >
        {localeShort[current]}
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label={label}
          className="glass-strong absolute right-0 top-full z-50 mt-3 min-w-44 animate-fade-in rounded-[6px] p-1.5 text-ink"
        >
          {options.map((code) => (
            <li key={code} role="option" aria-selected={code === current}>
              <a
                href={hrefFor(code)}
                hrefLang={code}
                lang={code}
                className="flex items-center justify-between gap-6 rounded-[6px] px-3.5 py-2.5 text-sm hover:bg-tint-strong"
              >
                {localeNames[code]}
                {code === current && <Check className="size-4 text-accent" aria-hidden />}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
