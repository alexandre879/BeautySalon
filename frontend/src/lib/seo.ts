import type { Metadata } from "next";

import type { Site } from "./types";

/** Canonical + hreflang alternates for a page path ("" for home, "/services", ...). */
export function alternates(site: Site, locale: string, path: string): Metadata["alternates"] {
  const languages: Record<string, string> = {};
  for (const code of site.languages) languages[code] = `/${code}${path}`;
  languages["x-default"] = `/${site.default_language}${path}`;
  return { canonical: `/${locale}${path}`, languages };
}

export function pageMetadata(
  site: Site | null,
  locale: string,
  path: string,
  page: string,
  fallback: { title?: string; description?: string; image?: { jpg: string | null; lg: string; width: number; height: number } | null },
): Metadata {
  if (!site) return {};
  const seo = site.seo.pages[page];
  const title = seo?.title || fallback.title;
  const description = seo?.description || fallback.description || site.seo.description;
  const image = seo?.og_image ?? fallback.image ?? null;
  return {
    title: page === "home" ? { absolute: title || site.seo.title || site.brand.name } : title,
    description,
    alternates: alternates(site, locale, path),
    openGraph: {
      title: title || site.brand.name,
      description,
      url: `/${locale}${path}`,
      images: image ? [{ url: image.jpg || image.lg, width: image.width, height: image.height }] : undefined,
    },
    robots: seo?.noindex || site.tenant.is_demo ? { index: false, follow: !seo?.noindex } : undefined,
  };
}
