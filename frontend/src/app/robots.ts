import type { MetadataRoute } from "next";

import { getSite, requestOrigin } from "@/lib/server-api";

export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = await requestOrigin();
  const site = await getSite("en").catch(() => null);
  if (!site || site.tenant.is_demo) {
    // Demonstration salons and unknown hosts are never indexed.
    return { rules: [{ userAgent: "*", disallow: "/" }] };
  }
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/*/admin", "/*/platform", "/*/booking/", "/api/"] }],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
