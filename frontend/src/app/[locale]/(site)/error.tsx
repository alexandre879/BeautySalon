"use client";

import { useEffect } from "react";

import { useSiteI18n } from "@/i18n/client";

export default function SiteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { m } = useSiteI18n();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 py-24 text-center">
      <h1 className="font-display text-display-md">{m.common.errorTitle}</h1>
      <p className="mt-5 text-muted">{m.common.errorText}</p>
      <button onClick={reset} className="pill-primary mt-12 inline-flex h-[54px] items-center rounded-full px-9 text-[0.74rem] font-semibold uppercase tracking-[0.2em] uppercase-latin">
        {m.common.retry}
      </button>
    </div>
  );
}
