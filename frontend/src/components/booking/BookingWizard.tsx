"use client";

import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft, CalendarPlus, Check, ChevronLeft, ChevronRight, Clock, Copy, Loader2, Phone, Search, Sparkles, User,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useSite } from "@/components/site/SiteContext";
import SmartImage from "@/components/ui/SmartImage";
import { useSiteI18n } from "@/i18n/client";
import { fromPrice, longDate, MONTHS, WEEKDAYS_SHORT } from "@/i18n/format";
import { cn } from "@/lib/cn";
import { telHref } from "@/lib/links";
import { ApiError, publicFetch } from "@/lib/public-api";
import type { Category, PublicAppointment, PublicService, Slot, Specialist } from "@/lib/types";

type Step = 0 | 1 | 2 | 3 | 4 | 5;
type EmployeeChoice = number | "any" | null;
type Details = { full_name: string; phone: string; email: string; note: string; website: string };

const ease = [0.22, 1, 0.36, 1] as const;

function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function icsDate(iso: string) {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function downloadIcs(appt: PublicAppointment, salon: string, address: string) {
  const esc = (v: string) => v.replace(/[\\,;]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
  const body = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Salon Platform//Booking//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:${appt.reference}@salon-booking`, `DTSTAMP:${icsDate(new Date().toISOString())}`,
    `DTSTART:${icsDate(appt.start)}`, `DTEND:${icsDate(appt.end)}`,
    `SUMMARY:${esc(`${appt.service.name} — ${salon}`)}`, `LOCATION:${esc(address)}`,
    `DESCRIPTION:${esc(`${appt.specialist.name} · ${appt.reference}`)}`, "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([body], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${appt.reference}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function BookingWizard({
  services,
  categories,
  specialists,
  initialServiceId,
  initialEmployeeId,
}: {
  services: PublicService[];
  categories: Category[];
  specialists: Specialist[];
  initialServiceId?: number;
  initialEmployeeId?: number;
}) {
  const site = useSite();
  const { m, locale, fmt, money, duration } = useSiteI18n();
  const b = m.booking;
  const bookable = useMemo(() => services.filter((s) => s.bookable), [services]);
  const specialistById = useMemo(() => new Map(specialists.map((s) => [s.id, s])), [specialists]);

  const initialService = bookable.find((s) => s.id === initialServiceId) ?? null;
  const initialEmployee =
    initialEmployeeId && (!initialService || initialService.employees.includes(initialEmployeeId)) ? initialEmployeeId : null;

  const [serviceId, setServiceId] = useState<number | null>(initialService?.id ?? null);
  const [employee, setEmployee] = useState<EmployeeChoice>(initialEmployee);
  const [step, setStep] = useState<Step>(initialService ? (initialEmployee ? 2 : 1) : 0);
  const [query, setQuery] = useState("");
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [details, setDetails] = useState<Details>({ full_name: "", phone: "", email: "", note: "", website: "" });
  const [errors, setErrors] = useState<Partial<Record<keyof Details, string>>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<PublicAppointment | null>(null);
  const topRef = useRef<HTMLDivElement>(null);

  const service = bookable.find((s) => s.id === serviceId) ?? null;
  const employeeFilter = initialEmployeeId && !initialService ? initialEmployeeId : null;
  const serviceSpecialists = useMemo(
    () => (service ? service.employees.map((id) => specialistById.get(id)).filter(Boolean) as Specialist[] : []),
    [service, specialistById],
  );
  const chosenSpecialist = typeof employee === "number" ? specialistById.get(employee) ?? null : null;
  const assignedSpecialist = result ? specialistById.get(result.specialist.id) : null;

  const shownStep = useRef(step);
  useEffect(() => {
    // Only scroll when the step actually changes, not when the page first opens.
    if (shownStep.current === step) return;
    shownStep.current = step;
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [step]);

  // ------------------------------------------------------------ calendar
  const today = useMemo(() => new Date(), []);
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [dates, setDates] = useState<{ key: string; list: Set<string>; first: string; last: string } | null>(null);
  const [datesLoading, setDatesLoading] = useState(false);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slotsLoading, setSlotsLoading] = useState(false);

  const monthKey = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
  const employeeParam = typeof employee === "number" ? String(employee) : "";

  const loadDates = useCallback(async () => {
    if (!service) return;
    setDatesLoading(true);
    try {
      const res = await publicFetch<{ dates: string[]; first_bookable: string; last_bookable: string }>(
        `availability/dates/?service=${service.id}&employee=${employeeParam}&month=${monthKey}`,
      );
      setDates({ key: `${service.id}-${employeeParam}-${monthKey}`, list: new Set(res.dates), first: res.first_bookable, last: res.last_bookable });
    } catch {
      setNotice(m.common.errorText);
    } finally {
      setDatesLoading(false);
    }
  }, [service, employeeParam, monthKey, m.common.errorText]);

  const loadSlots = useCallback(async (day: string) => {
    if (!service) return;
    setSlotsLoading(true);
    setSlots(null);
    try {
      const res = await publicFetch<{ slots: Slot[] }>(`availability/slots/?service=${service.id}&employee=${employeeParam}&date=${day}`);
      setSlots(res.slots);
    } catch {
      setNotice(m.common.errorText);
      setSlots([]);
    } finally {
      setSlotsLoading(false);
    }
  }, [service, employeeParam, m.common.errorText]);

  useEffect(() => {
    if (step === 2) void loadDates();
  }, [step, loadDates]);

  // ------------------------------------------------------------- actions
  const chooseService = (s: PublicService) => {
    setServiceId(s.id);
    setDate(null);
    setSlot(null);
    if (employeeFilter && s.employees.includes(employeeFilter)) {
      setEmployee(employeeFilter);
      setStep(2);
      return;
    }
    if (employee !== null && employee !== "any" && !s.employees.includes(employee)) setEmployee(null);
    setStep(1);
  };

  const chooseEmployee = (choice: EmployeeChoice) => {
    setEmployee(choice);
    setDate(null);
    setSlot(null);
    setStep(2);
  };

  const chooseDate = (day: string) => {
    setDate(day);
    setSlot(null);
    void loadSlots(day);
  };

  const chooseSlot = (s: Slot) => {
    setSlot(s);
    setStep(3);
  };

  const validate = (): boolean => {
    const e: typeof errors = {};
    if (details.full_name.trim().length < 2) e.full_name = b.nameRequired;
    if (details.phone.replace(/\D/g, "").length < 9) e.phone = b.phoneInvalid;
    if (details.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email)) e.email = b.emailInvalid;
    if (!details.email && site.booking.require_email) e.email = b.emailRequired;
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async () => {
    if (!service || !slot) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const res = await publicFetch<PublicAppointment>("bookings/", {
        method: "POST",
        lang: locale,
        body: JSON.stringify({
          service: service.id,
          employee: typeof employee === "number" ? employee : null,
          start: slot.start,
          customer: { full_name: details.full_name.trim(), phone: details.phone.trim(), email: details.email.trim() },
          note: details.note.trim(),
          language: locale,
          website: details.website,
        }),
      });
      setResult(res);
      setStep(5);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setNotice(b.slotTaken);
        setSlot(null);
        setStep(2);
        if (date) void loadSlots(date);
      } else if (err instanceof ApiError && err.status === 400 && err.body.errors) {
        const fieldErrors = (err.body.errors.customer ?? {}) as Record<string, string[]>;
        const mapped: typeof errors = {};
        for (const key of ["full_name", "phone", "email"] as const) if (fieldErrors[key]) mapped[key] = String(fieldErrors[key][0]);
        if (Object.keys(mapped).length) {
          setErrors(mapped);
          setStep(3);
        } else setNotice(err.body.detail && err.body.code !== "invalid" ? err.body.detail : b.genericError);
      } else {
        setNotice(b.genericError);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!site.booking.enabled) {
    return <p className="mx-auto max-w-xl py-24 text-center text-lg text-muted">{b.disabled}</p>;
  }

  const stepNames = [b.steps.service, b.steps.specialist, b.steps.time, b.steps.details, b.steps.review];
  const priceLabel = service && service.final_price !== null
    ? service.price_is_from
      ? fromPrice(locale, money(service.final_price, site.booking.currency), m.common.from)
      : money(service.final_price, site.booking.currency)
    : "";
  const specialistLabel = chosenSpecialist?.name ?? (employee === "any" ? b.anySpecialist : null);
  const visibleServices = bookable
    .filter((s) => !employeeFilter || s.employees.includes(employeeFilter))
    .filter((s) => !query || s.name.toLowerCase().includes(query.toLowerCase()));

  return (
    <div ref={topRef} className={cn("scroll-mt-28", service && step < 5 && "pb-24 lg:pb-0")}>
      {step < 5 && (
        <div className="mb-6 lg:hidden" aria-hidden>
          <div className="flex items-baseline justify-between gap-4 text-[0.7rem] uppercase tracking-[0.16em]">
            <span className="text-accent">{fmt(b.stepOf, { n: step + 1, total: 5 })}</span>
            <span className="truncate text-muted">{stepNames[step]}</span>
          </div>
          <div className="mt-3 grid grid-cols-5 gap-1.5">
            {stepNames.map((name, i) => (
              <span key={name} className={cn("h-[3px] rounded-full transition-colors duration-500", i <= step ? "bg-accent" : "bg-tint-strong")} />
            ))}
          </div>
        </div>
      )}
      {step < 5 && (
        <ol className="glass mb-10 hidden grid-cols-5 gap-1 rounded-full p-1.5 lg:grid" aria-label={fmt(b.stepOf, { n: step + 1, total: 5 })}>
          {stepNames.map((name, i) => (
            <li key={name} aria-current={i === step ? "step" : undefined}>
              <button
                type="button"
                disabled={i >= step}
                onClick={() => setStep(i as Step)}
                className={cn(
                  "flex h-11 w-full items-center justify-center gap-2 rounded-full px-2 text-[0.8rem] tracking-wide transition-all duration-500 disabled:cursor-default",
                  i === step ? "pill-primary" : i < step ? "text-ink hover:bg-tint-strong" : "text-faint",
                )}
              >
                <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-[0.72rem] tabular-nums", i === step ? "bg-white/20" : i < step ? "bg-accent text-on-primary" : "bg-ink/[0.06]")}>
                  {i < step ? <Check className="size-3.5" aria-hidden /> : i + 1}
                </span>
                <span className="truncate">{name}</span>
              </button>
            </li>
          ))}
        </ol>
      )}

      <div className={cn("grid gap-10", step < 5 && "lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-16")}>
        <div className="min-w-0">
          {notice && (
            <div role="alert" className="glass mb-5 rounded-[6px] px-5 py-4 text-[0.95rem]">
              <span className="mr-2 inline-block size-2 rounded-full bg-accent align-middle" aria-hidden />{notice}
            </div>
          )}
          <div className="glass rounded-[6px] p-5 md:p-9">
          <AnimatePresence mode="wait">
            <motion.div key={step} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.35, ease }}>
              {/* ------------------------------------------------ service */}
              {step === 0 && (
                <section aria-labelledby="step-title">
                  <h2 id="step-title" className="font-display text-display-sm mb-8">{b.chooseService}</h2>
                  <label className="relative mb-8 block">
                    <span className="sr-only">{b.searchServices}</span>
                    <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={b.searchServices}
                      className="h-12 w-full rounded-full border border-line bg-tint pl-11 pr-4 text-[0.95rem] outline-none transition-colors focus:border-accent focus:bg-tint-strong"
                    />
                  </label>
                  {visibleServices.length === 0 && <p className="py-10 text-muted">{b.noServiceMatch}</p>}
                  {[...categories, { id: -1, name: "", slug: "", description: "", image: null, services_count: null }].map((cat) => {
                    const list = visibleServices.filter((s) => (cat.id === -1 ? !categories.some((c) => c.id === s.category) : s.category === cat.id));
                    if (!list.length) return null;
                    return (
                      <div key={cat.id} className="mb-10">
                        {cat.name && <h3 className="eyebrow mb-3 text-muted">{cat.name}</h3>}
                        <ul className="space-y-1" role="list">
                          {list.map((s) => (
                            <li key={s.id}>
                              <button
                                type="button"
                                onClick={() => chooseService(s)}
                                aria-pressed={serviceId === s.id}
                                className={cn(
                                  "flex w-full items-center gap-4 rounded-[6px] px-3 py-3 text-left transition-colors hover:bg-tint-strong md:gap-5",
                                  serviceId === s.id && "bg-tint-strong",
                                )}
                              >
                                <span className="size-14 shrink-0 overflow-hidden rounded-[6px] bg-surface">
                                  {s.image && <SmartImage asset={s.image} alt="" sizes="56px" className="img-cover" />}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-[1.05rem] font-medium">{s.name}</span>
                                  <span className="mt-1 flex items-center gap-1.5 text-sm text-muted"><Clock className="size-3.5" aria-hidden />{duration(s.duration_minutes)}</span>
                                </span>
                                <span className="shrink-0 pr-2 text-right font-display text-[1.15rem] tabular-nums">
                                  {s.discounted && s.price && <s className="mr-2 font-sans text-[0.8rem] text-faint">{money(s.price, site.booking.currency)}</s>}
                                  {s.final_price !== null && (
                                    <span className="gold-text">
                                      {s.price_is_from
                                        ? fromPrice(locale, money(s.final_price, site.booking.currency), m.common.from)
                                        : money(s.final_price, site.booking.currency)}
                                    </span>
                                  )}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </section>
              )}

              {/* --------------------------------------------- specialist */}
              {step === 1 && service && (
                <section aria-labelledby="step-title">
                  <h2 id="step-title" className="font-display text-display-sm mb-8">{b.chooseSpecialist}</h2>
                  <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {site.booking.allow_any_specialist && service.employees.length > 1 && (
                      <li>
                        <button
                          type="button"
                          onClick={() => chooseEmployee("any")}
                          aria-pressed={employee === "any"}
                          className={cn("flex h-full w-full items-center gap-4 rounded-[6px] bg-tint p-4 text-left transition-all hover:bg-tint-strong", employee === "any" && "bg-tint-strong ring-2 ring-primary")}
                        >
                          <span className="flex size-16 shrink-0 items-center justify-center rounded-[6px] bg-accent-soft text-accent"><Sparkles className="size-6" aria-hidden /></span>
                          <span>
                            <span className="block font-medium">{b.anySpecialist}</span>
                            <span className="mt-1 block text-sm text-muted">{b.anySpecialistHint}</span>
                          </span>
                        </button>
                      </li>
                    )}
                    {serviceSpecialists.map((sp) => (
                      <li key={sp.id}>
                        <button
                          type="button"
                          onClick={() => chooseEmployee(sp.id)}
                          aria-pressed={employee === sp.id}
                          className={cn("flex h-full w-full items-center gap-4 rounded-[6px] bg-tint p-4 text-left transition-all hover:bg-tint-strong", employee === sp.id && "bg-tint-strong ring-2 ring-primary")}
                        >
                          <span className="size-16 shrink-0 overflow-hidden rounded-[6px] bg-surface">
                            {sp.photo ? <SmartImage asset={sp.photo} alt="" sizes="64px" className="img-cover" /> : <span className="flex h-full items-center justify-center text-accent"><User className="size-6" aria-hidden /></span>}
                          </span>
                          <span className="min-w-0">
                            <span className="block font-medium">{sp.name}</span>
                            <span className="mt-1 block truncate text-sm text-muted">{sp.title}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* ---------------------------------------------- date/time */}
              {step === 2 && service && (
                <section aria-labelledby="step-title">
                  <h2 id="step-title" className="font-display text-display-sm mb-8">{b.chooseDate}</h2>
                  <Calendar
                    cursor={cursor}
                    setCursor={setCursor}
                    available={dates?.list ?? new Set()}
                    loading={datesLoading}
                    first={dates?.first}
                    last={dates?.last}
                    selected={date}
                    onSelect={chooseDate}
                  />
                  {!datesLoading && dates && dates.list.size === 0 && <p className="mt-6 text-sm text-muted">{b.noDates}</p>}
                  {date && (
                    <div className="mt-12">
                      <h3 className="font-display mb-6 text-[1.5rem]">{b.chooseTime} · <span className="text-muted">{longDate(locale, date)}</span></h3>
                      {slotsLoading && <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="size-4 animate-spin" aria-hidden />{b.loadingSlots}</p>}
                      {slots && slots.length === 0 && <p className="text-muted">{b.noSlots}</p>}
                      {slots && slots.length > 0 && (
                        <div className="space-y-7">
                          {[
                            { label: b.morning, list: slots.filter((s) => s.time < "12:00") },
                            { label: b.afternoon, list: slots.filter((s) => s.time >= "12:00" && s.time < "17:00") },
                            { label: b.evening, list: slots.filter((s) => s.time >= "17:00") },
                          ].filter((g) => g.list.length).map((g) => (
                            <div key={g.label}>
                              <p className="mb-3 text-sm text-muted">{g.label}</p>
                              <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6">
                                {g.list.map((s) => (
                                  <li key={s.start}>
                                    <button
                                      type="button"
                                      onClick={() => chooseSlot(s)}
                                      aria-pressed={slot?.start === s.start}
                                      className={cn(
                                        "h-11 w-full rounded-full text-[0.95rem] tabular-nums transition-all",
                                        slot?.start === s.start ? "pill-primary" : "bg-tint hover:-translate-y-0.5 hover:bg-tint-strong",
                                      )}
                                    >
                                      {s.time}
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}

              {/* ------------------------------------------------ details */}
              {step === 3 && (
                <section aria-labelledby="step-title">
                  <h2 id="step-title" className="font-display text-display-sm mb-8">{b.yourDetails}</h2>
                  <form
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (validate()) setStep(4);
                    }}
                    className="space-y-6"
                  >
                    <Field label={b.fullName} error={errors.full_name} id="bk-name">
                      <input id="bk-name" autoComplete="name" value={details.full_name} onChange={(e) => setDetails({ ...details, full_name: e.target.value })} className={inputCls(!!errors.full_name)} aria-invalid={!!errors.full_name} aria-describedby={errors.full_name ? "bk-name-err" : undefined} required />
                    </Field>
                    <Field label={b.phone} hint={b.phoneHint} error={errors.phone} id="bk-phone">
                      <input id="bk-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+995 5XX XX XX XX" value={details.phone} onChange={(e) => setDetails({ ...details, phone: e.target.value })} className={inputCls(!!errors.phone)} aria-invalid={!!errors.phone} aria-describedby={errors.phone ? "bk-phone-err" : "bk-phone-hint"} required />
                    </Field>
                    <Field label={site.booking.require_email ? b.email : b.emailOptional} hint={b.emailHint} error={errors.email} id="bk-email">
                      <input id="bk-email" type="email" autoComplete="email" value={details.email} onChange={(e) => setDetails({ ...details, email: e.target.value })} className={inputCls(!!errors.email)} aria-invalid={!!errors.email} aria-describedby={errors.email ? "bk-email-err" : "bk-email-hint"} />
                    </Field>
                    <Field label={b.note} id="bk-note">
                      <textarea id="bk-note" rows={3} maxLength={1000} placeholder={b.notePlaceholder} value={details.note} onChange={(e) => setDetails({ ...details, note: e.target.value })} className={cn(inputCls(false), "h-auto py-3")} />
                    </Field>
                    {/* Honeypot: invisible to people, attractive to bots. */}
                    <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
                      <label>Website<input tabIndex={-1} autoComplete="off" value={details.website} onChange={(e) => setDetails({ ...details, website: e.target.value })} /></label>
                    </div>
                    <button type="submit" className="pill-primary inline-flex h-[54px] items-center gap-2 rounded-full px-8 text-[0.9rem] font-medium transition">
                      {m.common.next}
                    </button>
                  </form>
                </section>
              )}

              {/* ------------------------------------------------- review */}
              {step === 4 && service && slot && (
                <section aria-labelledby="step-title">
                  <h2 id="step-title" className="font-display text-display-sm mb-8">{b.review}</h2>
                  <dl className="divide-y divide-line border-y border-line">
                    {[
                      { label: b.service, value: service.name, step: 0 as Step },
                      { label: b.specialist, value: chosenSpecialist?.name ?? b.anySpecialist, step: 1 as Step },
                      { label: b.date, value: `${longDate(locale, date!, true)} · ${slot.time}–${slot.end_time}`, step: 2 as Step },
                      { label: b.contact, value: [details.full_name, details.phone, details.email].filter(Boolean).join(" · "), step: 3 as Step },
                    ].map((row) => (
                      <div key={row.label} className="flex items-start justify-between gap-6 py-5">
                        <div>
                          <dt className="text-sm text-muted">{row.label}</dt>
                          <dd className="mt-1 text-[1.02rem]">{row.value}</dd>
                        </div>
                        <button type="button" onClick={() => setStep(row.step)} className="shrink-0 text-sm text-accent underline-offset-4 hover:underline">{b.change}</button>
                      </div>
                    ))}
                    {details.note && (
                      <div className="py-5"><dt className="text-sm text-muted">{b.note}</dt><dd className="mt-1 whitespace-pre-line">{details.note}</dd></div>
                    )}
                  </dl>
                  {site.booking.cancellation_policy && (
                    <div className="mt-8 rounded-[6px] bg-tint p-5 text-sm leading-relaxed">
                      <p className="font-medium">{b.policyTitle}</p>
                      <p className="mt-2 text-muted">{site.booking.cancellation_policy}</p>
                    </div>
                  )}
                  <p className="mt-6 text-sm text-muted">{b.agree}</p>
                  <button
                    type="button"
                    onClick={submit}
                    disabled={submitting}
                    className="pill-primary mt-8 inline-flex h-14 w-full items-center justify-center gap-3 rounded-full px-10 text-[0.95rem] font-medium transition disabled:opacity-60 sm:w-auto"
                  >
                    {submitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
                    {submitting ? b.confirming : b.confirm}
                  </button>
                </section>
              )}

              {/* ------------------------------------------------ success */}
              {step === 5 && result && (
                <section className="mx-auto max-w-2xl py-6 text-center" aria-live="polite">
                  <motion.span
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: "spring", stiffness: 220, damping: 18 }}
                    className="mx-auto flex size-20 items-center justify-center rounded-full bg-primary text-on-primary"
                  >
                    <Check className="size-9" strokeWidth={1.5} aria-hidden />
                  </motion.span>
                  <h2 className="font-display text-display-md mt-10">{fmt(b.successTitle, { name: details.full_name.split(" ")[0] })}</h2>
                  <p className="mt-4 text-lg text-muted">{result.status === "confirmed" ? b.successConfirmed : b.successPending}</p>
                  <div className="mx-auto mt-10 max-w-md rounded-[6px] bg-tint p-6 text-left">
                    <p className="text-sm text-muted">{b.reference}</p>
                    <p className="font-display mt-1 text-[2rem] tracking-[0.12em]">{result.reference}</p>
                    <dl className="mt-6 space-y-3 border-t border-line pt-6 text-[0.95rem]">
                      <div className="flex justify-between gap-4"><dt className="text-muted">{b.service}</dt><dd className="text-right">{result.service.name}</dd></div>
                      <div className="flex justify-between gap-4"><dt className="text-muted">{b.specialist}</dt><dd className="text-right">{assignedSpecialist?.name ?? result.specialist.name}</dd></div>
                      <div className="flex justify-between gap-4"><dt className="text-muted">{b.date}</dt><dd className="text-right">{longDate(locale, result.date)}</dd></div>
                      <div className="flex justify-between gap-4"><dt className="text-muted">{b.time}</dt><dd className="text-right tabular-nums">{result.time}–{result.end_time}</dd></div>
                      {result.price && <div className="flex justify-between gap-4"><dt className="text-muted">{b.price}</dt><dd className="text-right tabular-nums">{money(result.price, result.currency)}</dd></div>}
                    </dl>
                  </div>
                  <div className="mt-8 flex flex-wrap justify-center gap-3">
                    <button type="button" onClick={() => downloadIcs(result, site.brand.name, [site.contact.address, site.contact.city].filter(Boolean).join(", "))} className="inline-flex h-12 items-center gap-2 rounded-full bg-tint px-6 text-sm hover:bg-tint-strong">
                      <CalendarPlus className="size-4" aria-hidden />{b.addToCalendar}
                    </button>
                    {result.token && (
                      <Link href={`/${locale}/booking/${result.token}`} className="pill-primary inline-flex h-12 items-center gap-2 rounded-full px-6 text-sm">
                        {b.manage}
                      </Link>
                    )}
                  </div>
                  {result.token && <ManageLink token={result.token} />}
                  <button
                    type="button"
                    onClick={() => {
                      setResult(null);
                      setServiceId(null);
                      setEmployee(null);
                      setDate(null);
                      setSlot(null);
                      setStep(0);
                    }}
                    className="mt-10 text-sm text-muted underline underline-offset-4 hover:text-ink"
                  >
                    {b.bookAnother}
                  </button>
                </section>
              )}
            </motion.div>
          </AnimatePresence>
          </div>
        </div>

        {step < 5 && (
          <aside className="hidden lg:block" aria-label={b.summaryTitle}>
            <div className="glass rounded-[6px] p-6 lg:sticky lg:top-28">
              <p className="eyebrow mb-5 text-accent">{b.summaryTitle}</p>
              {service ? (
                <>
                  <div className="flex gap-4">
                    <span className="size-16 shrink-0 overflow-hidden rounded-[6px] bg-surface">
                      {service.image && <SmartImage asset={service.image} alt="" sizes="64px" className="img-cover" />}
                    </span>
                    <div className="min-w-0">
                      <p className="font-display text-[1.25rem] leading-snug">{service.name}</p>
                      <p className="mt-1 text-sm text-muted">{duration(service.duration_minutes)}</p>
                    </div>
                  </div>
                  <dl className="mt-6 space-y-3 border-t border-line pt-5 text-sm">
                    {specialistLabel && (
                      <div className="flex justify-between gap-4"><dt className="text-muted">{b.specialist}</dt><dd className="text-right">{specialistLabel}</dd></div>
                    )}
                    {date && <div className="flex justify-between gap-4"><dt className="text-muted">{b.date}</dt><dd className="text-right">{longDate(locale, date)}</dd></div>}
                    {slot && <div className="flex justify-between gap-4"><dt className="text-muted">{b.time}</dt><dd className="text-right tabular-nums">{slot.time}–{slot.end_time}</dd></div>}
                    {priceLabel && (
                      <div className="flex items-baseline justify-between gap-4 border-t border-line pt-4">
                        <dt className="text-base">{b.total}</dt>
                        <dd className="tabular-nums">
                          {service.discounted && service.price && <s className="mr-2 text-sm text-faint">{money(service.price, site.booking.currency)}</s>}
                          <span className="gold-text font-display text-[1.5rem]">{priceLabel}</span>
                        </dd>
                      </div>
                    )}
                  </dl>
                  {step > 0 && (
                    <button type="button" onClick={() => setStep((step - 1) as Step)} className="mt-6 inline-flex items-center gap-2 text-sm text-muted hover:text-ink">
                      <ArrowLeft className="size-4" aria-hidden />{m.common.back}
                    </button>
                  )}
                </>
              ) : (
                <p className="text-sm leading-relaxed text-muted">{b.summaryEmpty}</p>
              )}
              {(site.booking.cancellation_policy || site.contact.phone) && (
                <div className="mt-6 space-y-4 border-t border-line pt-5 text-[0.82rem] leading-relaxed">
                  {site.booking.cancellation_policy && (
                    <div>
                      <p className="font-medium">{b.policyTitle}</p>
                      <p className="mt-1 line-clamp-3 text-muted">{site.booking.cancellation_policy}</p>
                    </div>
                  )}
                  {site.contact.phone && (
                    <a href={telHref(site.contact.phone)} className="flex items-center gap-2 text-muted transition-colors hover:text-accent">
                      <Phone className="size-3.5 shrink-0" aria-hidden />
                      <span>{b.questions}: <span className="text-ink">{site.contact.phone}</span></span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Phones: compact summary pinned to the bottom so the step itself comes first. */}
      {service && step < 5 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-canvas/90 px-4 pt-3 backdrop-blur-xl lg:hidden" style={{ paddingBottom: "max(env(safe-area-inset-bottom), 12px)" }}>
          <div className="mx-auto flex max-w-xl items-center gap-3">
            {step > 0 && (
              <button type="button" onClick={() => setStep((step - 1) as Step)} className="flex size-11 shrink-0 items-center justify-center rounded-full border border-line transition-colors hover:border-accent hover:text-accent" aria-label={m.common.back}>
                <ArrowLeft className="size-4" aria-hidden />
              </button>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[0.92rem] font-medium">{service.name}</p>
              <p className="truncate text-[0.76rem] text-muted">
                {[specialistLabel, date && longDate(locale, date), slot?.time].filter(Boolean).join(" · ") || duration(service.duration_minutes)}
              </p>
            </div>
            {priceLabel && <p className="gold-text font-display shrink-0 text-[1.3rem] tabular-nums">{priceLabel}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

function inputCls(invalid: boolean) {
  return cn(
    "h-12 w-full rounded-[6px] border bg-tint px-4 text-[0.98rem] outline-none transition-colors focus:bg-tint-strong",
    invalid ? "border-danger focus:border-danger" : "border-line focus:border-accent",
  );
}

function Field({ label, hint, error, id, children }: { label: string; hint?: string; error?: string; id: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-medium">{label}</label>
      {children}
      {error ? (
        <p id={`${id}-err`} className="mt-2 text-sm text-danger">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-2 text-sm text-faint">{hint}</p>
      ) : null}
    </div>
  );
}

function ManageLink({ token }: { token: string }) {
  const { m, locale } = useSiteI18n();
  const [copied, setCopied] = useState(false);
  const url = typeof window !== "undefined" ? `${window.location.origin}/${locale}/booking/${token}` : "";
  return (
    <div className="mx-auto mt-8 max-w-md text-left text-sm">
      <p className="text-muted">{m.booking.saveLink}</p>
      <div className="mt-2 flex items-center gap-2 rounded-full bg-tint p-1.5 pl-4">
        <span className="min-w-0 flex-1 truncate font-mono text-xs">{url}</span>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              /* clipboard unavailable */
            }
          }}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-canvas px-3 text-xs"
        >
          {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
          {copied ? m.booking.copied : m.booking.copyLink}
        </button>
      </div>
    </div>
  );
}

function Calendar({
  cursor, setCursor, available, loading, first, last, selected, onSelect,
}: {
  cursor: Date;
  setCursor: (d: Date) => void;
  available: Set<string>;
  loading: boolean;
  first?: string;
  last?: string;
  selected: string | null;
  onSelect: (day: string) => void;
}) {
  const { m, locale } = useSiteI18n();
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => ymd(new Date(year, month, i + 1)))];
  const thisMonth = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`;
  const canPrev = `${year}-${String(month + 1).padStart(2, "0")}` > thisMonth;
  const canNext = !last || ymd(new Date(year, month + 1, 1)) <= last;
  void first;

  return (
    <div className="max-w-md">
      <div className="mb-5 flex items-center justify-between">
        <button type="button" disabled={!canPrev} onClick={() => setCursor(new Date(year, month - 1, 1))} className="flex size-10 items-center justify-center rounded-full bg-tint hover:bg-tint-strong disabled:opacity-30" aria-label={m.booking.previousMonth}>
          <ChevronLeft className="size-4" aria-hidden />
        </button>
        <p className="font-medium" aria-live="polite">{MONTHS[locale][month]} {year}</p>
        <button type="button" disabled={!canNext} onClick={() => setCursor(new Date(year, month + 1, 1))} className="flex size-10 items-center justify-center rounded-full bg-tint hover:bg-tint-strong disabled:opacity-30" aria-label={m.booking.nextMonth}>
          <ChevronRight className="size-4" aria-hidden />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-faint">
        {WEEKDAYS_SHORT[locale].map((d) => <span key={d} className="py-2">{d}</span>)}
      </div>
      <div className={cn("grid grid-cols-7 gap-1 transition-opacity", loading && "opacity-40")} role="grid">
        {cells.map((day, i) =>
          day ? (
            <button
              key={day}
              type="button"
              disabled={!available.has(day)}
              onClick={() => onSelect(day)}
              aria-pressed={selected === day}
              aria-label={longDate(locale, day, true)}
              className={cn(
                "relative aspect-square rounded-full text-[0.95rem] tabular-nums transition-colors",
                selected === day
                  ? "pill-primary"
                  : available.has(day)
                    ? "bg-tint hover:bg-tint-strong"
                    : "cursor-not-allowed text-faint/60 line-through decoration-transparent",
              )}
            >
              {Number(day.slice(8))}
              {available.has(day) && selected !== day && <span className="absolute bottom-1.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-accent" aria-hidden />}
            </button>
          ) : (
            <span key={`e${i}`} />
          ),
        )}
      </div>
    </div>
  );
}
