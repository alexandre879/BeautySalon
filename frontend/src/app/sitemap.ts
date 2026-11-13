import type { MetadataRoute } from "next";

import { getSitemapData, requestOrigin } from "@/lib/server-api";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const data = await getSitemapData("en").catch(() => null);
  if (!data) return [];
  const origin = await requestOrigin();
  const langs = data.languages;
  const entry = (path: string, lastModified: string, priority: number): MetadataRoute.Sitemap[number] => ({
    url: `${origin}/${data.default_language}${path}`,
    lastModified,
    priority,
    alternates: { languages: Object.fromEntries(langs.map((l) => [l, `${origin}/${l}${path}`])) },
  });
  const pages: [string, string, number][] = [
    ["", "home", 1],
    ["/services", "services", 0.9],
    ["/specialists", "specialists", 0.7],
    ["/offers", "offers", 0.6],
    ["/contact", "contact", 0.7],
    ["/book", "book", 0.8],
  ];
  if (data.has_gallery) pages.push(["/gallery", "gallery", 0.6]);
  return [
    ...pages.filter(([, key]) => !data.noindex_pages.includes(key)).map(([path, , p]) => entry(path, data.updated_at, p)),
    ...data.services.map((s) => entry(`/services/${s.slug}`, s.updated_at, 0.8)),
    ...data.specialists.map((s) => entry(`/specialists/${s.slug}`, s.updated_at, 0.6)),
  ];
}
