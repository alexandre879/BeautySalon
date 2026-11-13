"use client";

import { AnimatePresence, motion } from "motion/react";
import { CalendarClock, Loader2, Phone } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { useSite } from "@/components/site/SiteContext";
import { useSiteI18n } from "@/i18n/client";
import { longDate } from "@/i18n/format";
import { cn } from "@/lib/cn";
import { telHref } from "@/lib/links";
import { ApiError, publicFetch } from "@/lib/public-api";
import type { PublicAppointment } from "@/lib/types";

const STATUS_STYLE: Record<PublicAppointment["status"], string> = {
  pending: "bg-warning-soft text-warning",
  confirmed: "bg-success-soft text-success",
  completed: "bg-surface text-ink",
  cancelled: "bg-danger-soft text-danger",
  no_show: "bg-danger-soft text-danger",
};

export default function ManageBooking({ token }: { token: string }) {
  const site = useSite();
  const { m, locale, fmt, money, duration, date: fmtDate, time: fmtTime } = useSiteI18n();
  const [appt, setAppt] = useState<PublicAppointment | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [dialog, setDialog] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const cancelBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;
    publicFetch<PublicAppointment>(`bookings/${encodeURIComponent(token)}/`, { lang: locale })
      .then((data) => active && (setAppt(data), setState("ready")))
      .catch((err) => active && setState(err instanceof ApiError && err.status === 404 ? "missing" : "error"));
    return () => {
      active = false;
    };
  }, [token, locale]);

  useEffect(() => {
    if (!dialog) return;
    cancelBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && setDialog(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [dialog, busy]);

  const cancel = async () => {
    setBusy(true);
    try {
      const data = await publicFetch<PublicAppointment>(`bookings/${encodeURIComponent(token)}/cancel/`, {
        method: "POST",
        lang: locale,
        body: JSON.stringify({ reason }),
      });
      setAppt(data);
      setMessage(m.manage.cancelled);
      setDialog(false);
    } catch (err) {
      setMessage(err instanceof ApiError && err.status === 403 ? m.manage.tooLate : m.common.errorText);
      setDialog(false);
    } finally {
      setBusy(false);
    }
  };

  if (state === "loading") {
    return <p className="flex items-center gap-2 py-20 text-muted"><Loader2 className="size-4 animate-spin" aria-hidden />{m.common.loading}</p>;
  }
  if (state !== "ready" || !appt) {
    return (
      <div className="py-16">
        <h1 className="font-display text-display-md">{m.manage.title}</h1>
        <p className="mt-5 text-muted">{state === "missing" ? m.manage.notFound : m.common.errorText}</p>
        <Link href={`/${locale}`} className="mt-8 inline-block underline underline-offset-4">{m.common.backHome}</Link>
      </div>
    );
  }

  return (
    <div className="glass rounded-[6px] p-6 md:p-10">
      <p className="eyebrow mb-4 text-accent">{site.brand.name}</p>
      <h1 className="font-display text-display-lg">{m.manage.title}</h1>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <span className={cn("px-3 py-1 text-sm font-medium rounded-full", STATUS_STYLE[appt.status])}>{m.manage.status[appt.status]}</span>
        <span className="text-sm text-muted">{m.booking.reference}: <span className="font-semibold tracking-wider text-ink">{appt.reference}</span></span>
      </div>
      {message && <div role="status" className="mt-8 border-l-2 border-accent bg-accent-soft px-5 py-4">{message}</div>}

      <dl className="mt-10 divide-y divide-line border-y border-line">
        <Row label={m.booking.service} value={appt.service.name} />
        <Row label={m.booking.specialist} value={appt.specialist.name} />
        <Row label={m.booking.date} value={longDate(locale, appt.date, true)} />
        <Row label={m.booking.time} value={`${appt.time} – ${appt.end_time} · ${duration(appt.service.duration_minutes)}`} />
        {appt.price && <Row label={m.booking.price} value={money(appt.price, appt.currency)} />}
        <Row label={m.booking.contact} value={`${appt.customer_name} · ${appt.customer_phone_masked}`} />
      </dl>

      {appt.can_cancel && (
        <p className="mt-8 flex items-center gap-2 text-sm text-muted">
          <CalendarClock className="size-4" aria-hidden />
          {fmt(m.manage.deadline, { date: `${fmtDate(appt.cancel_deadline, { day: "numeric", month: "long" })}, ${fmtTime(appt.cancel_deadline)}` })}
        </p>
      )}
      {!appt.can_cancel && appt.cancel_blocked_reason === "too_late" && <p className="mt-8 text-sm text-muted">{m.manage.tooLate}</p>}
      {appt.cancellation_policy && (
        <div className="mt-6 rounded-[6px] bg-tint p-5 text-sm leading-relaxed">
          <p className="font-medium">{m.booking.policyTitle}</p>
          <p className="mt-2 text-muted">{appt.cancellation_policy}</p>
        </div>
      )}

      <div className="mt-10 flex flex-wrap gap-3">
        {appt.can_cancel && (
          <button type="button" onClick={() => setDialog(true)} className="inline-flex h-12 items-center border border-danger/40 px-6 text-sm text-danger transition-colors hover:bg-red-50 rounded-full">
            {m.manage.cancel}
          </button>
        )}
        {site.contact.phone && (
          <a href={telHref(site.contact.phone)} className="inline-flex h-12 items-center gap-2 border border-line px-6 text-sm hover:border-ink rounded-full">
            <Phone className="size-4" aria-hidden />{m.manage.callSalon}
          </a>
        )}
        <Link href={`/${locale}/book`} className="pill-primary inline-flex h-12 items-center rounded-full px-6 text-sm">{m.booking.bookAnother}</Link>
      </div>

      <AnimatePresence>
        {dialog && (
          <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-4 sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => !busy && setDialog(false)}>
            <motion.div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="cancel-title"
              aria-describedby="cancel-text"
              onClick={(e) => e.stopPropagation()}
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 24, opacity: 0 }}
              className="glass-strong w-full max-w-md rounded-[6px] p-7 text-ink"
            >
              <h2 id="cancel-title" className="font-display text-[1.8rem] leading-tight">{m.manage.cancelTitle}</h2>
              <p id="cancel-text" className="mt-3 text-muted">{m.manage.cancelText}</p>
              <label className="mt-6 block text-sm">
                <span className="mb-2 block">{m.manage.cancelReason}</span>
                <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} rows={2} className="w-full rounded-[6px] border border-line bg-tint p-3 outline-none focus:border-accent" />
              </label>
              <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button ref={cancelBtn} type="button" onClick={() => setDialog(false)} disabled={busy} className="h-12 border border-line px-6 text-sm rounded-full">{m.manage.keep}</button>
                <button type="button" onClick={cancel} disabled={busy} className="inline-flex h-12 items-center justify-center gap-2 bg-danger px-6 text-sm text-white disabled:opacity-60 rounded-full">
                  {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
                  {busy ? m.manage.cancelling : m.manage.confirmCancel}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 py-5 sm:grid-cols-[180px_1fr]">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-[1.02rem]">{value}</dd>
    </div>
  );
}
