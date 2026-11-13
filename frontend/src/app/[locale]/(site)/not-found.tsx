import { headers } from "next/headers";
import Link from "next/link";

import { isLocale } from "@/i18n/config";
import { getSiteMessages } from "@/i18n/server";

export default async function NotFound() {
  const path = (await headers()).get("x-pathname") ?? "";
  const seg = path.split("/")[1];
  const locale = isLocale(seg) ? seg : "en";
  const m = await getSiteMessages(locale);
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 py-24 text-center">
      <p className="gold-text font-display text-[clamp(7rem,22vw,13rem)] italic leading-none">404</p>
      <h1 className="font-display text-display-sm mt-6">{m.common.notFoundTitle}</h1>
      <p className="mt-4 text-muted">{m.common.notFoundText}</p>
      <Link href={`/${locale}`} className="pill-primary mt-12 inline-flex h-[54px] items-center rounded-full px-9 text-[0.74rem] font-semibold uppercase tracking-[0.2em] uppercase-latin">
        {m.common.backHome}
      </Link>
    </div>
  );
}
