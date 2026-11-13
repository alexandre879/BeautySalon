"use client";

import {
  Ban, CalendarClock, Check, CheckCircle2, CreditCard, ExternalLink, Mail, Phone, RotateCcw, Search, UserX,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { useAdminI18n } from "@/i18n/client";
import { api, ApiError, fieldErrors } from "@/lib/admin-api";
import type { AdminAppointment, AdminCustomer, AdminEmployee, AdminService, Paginated } from "@/lib/admin-types";
import { cn } from "@/lib/cn";

import { useAuth } from "./AuthProvider";
import { invalidate, useDebounced, useResource } from "./hooks";
import { useSalon } from "./SalonContext";
import { todayIn, zonedISO } from "./time";
import {
  Avatar, Badge, Button, Drawer, errorMessage, Field, Input, LoadingRows, Modal, Select, StatusBadge, Switch,
  Textarea, useFeedback, useTr,
} from "./ui";

type Payment = { id: string; amount: string; tip_amount: string; method: string; status: string; paid_at: string; recorded_by_name: string };

/* ------------------------------------------------------------ slot picker */
export function SlotPicker({
  service, employee, day, value, onChange,
}: {
  service: number | null;
  employee: number | null;
  day: string;
  value: string | null;
  onChange: (iso: string, employees: number[]) => void;
}) {
  const { m } = useAdminI18n();
  const { data, loading } = useResource<{ slots: { start: string; time: string; employees: number[] }[] }>(
    service && day ? "admin/availability/" : null,
    { service, date: day, employee },
  );
  if (!service || !day) return null;
  if (loading && !data) return <p className="text-[0.8rem] text-a-faint">{m.common.loading}</p>;
  if (!data?.slots.length) return <p className="rounded-lg bg-a-hover px-3 py-2.5 text-[0.82rem] text-a-muted">{m.appointments.noSlots}</p>;
  return (
    <div className="grid max-h-48 grid-cols-4 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-6">
      {data.slots.map((s) => (
        <button
          key={s.start}
          type="button"
          onClick={() => onChange(s.start, s.employees)}
          className={cn(
            "h-8 rounded-md border text-[0.8rem] tabular transition-colors",
            value === s.start ? "border-a-accent bg-a-accent text-a-on-accent" : "border-a-line hover:border-a-line-strong hover:bg-a-hover",
          )}
        >
          {s.time}
        </button>
      ))}
    </div>
  );
}

/* --------------------------------------------------------- new appointment */
export function NewAppointmentModal({
  open, onClose, onCreated, preset,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (a: AdminAppointment) => void;
  preset?: { employee?: number; day?: string; time?: string; customer?: AdminCustomer };
}) {
  const { m } = useAdminI18n();
  const tr = useTr();
  const { toast } = useFeedback();
  const salon = useSalon();
  const { data: services } = useResource<AdminService[]>(open ? "admin/services/" : null);
  const { data: employees } = useResource<AdminEmployee[]>(open ? "admin/employees/" : null);
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [query, setQuery] = useState("");
  const q = useDebounced(query, 250);
  const { data: found } = useResource<Paginated<AdminCustomer>>(open && mode === "existing" && q.length >= 2 ? "admin/customers/" : null, { search: q, page_size: 6 });
  const [customer, setCustomer] = useState<AdminCustomer | null>(null);
  const [nc, setNc] = useState({ full_name: "", phone: "", email: "" });
  const [service, setService] = useState<number | null>(null);
  const [employee, setEmployee] = useState<number | null>(null);
  const [day, setDay] = useState("");
  const [start, setStart] = useState<string | null>(null);
  const [manual, setManual] = useState("");
  const [override, setOverride] = useState(false);
  const [status, setStatus] = useState("confirmed");
  const [source, setSource] = useState("admin");
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [notify, setNotify] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMode(preset?.customer ? "existing" : "existing");
    setCustomer(preset?.customer ?? null);
    setQuery("");
    setNc({ full_name: "", phone: "", email: "" });
    setService(null);
    setEmployee(preset?.employee ?? null);
    setDay(preset?.day ?? todayIn(salon.tz));
    setStart(preset?.day && preset?.time ? zonedISO(preset.day, preset.time, salon.tz) : null);
    setManual(preset?.time ?? "");
    setOverride(false);
    setStatus("confirmed");
    setSource("admin");
    setPrice("");
    setNote("");
    setNotify(true);
    setErrors({});
    setGeneral(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const svc = services?.find((s) => s.id === service);
  const eligible = useMemo(
    () => (employees ?? []).filter((e) => e.is_active && (!svc || svc.employee_links.some((l) => l.employee === e.id))),
    [employees, svc],
  );

  const submit = async () => {
    setSaving(true);
    setErrors({});
    setGeneral(null);
    const startAt = manual && (!start || override) ? zonedISO(day, manual, salon.tz) : start;
    try {
      const body: Record<string, unknown> = {
        service, employee, start_at: startAt, status, source, override_schedule: override,
        notify_customer: notify, internal_note: note, price: price || null,
      };
      if (mode === "existing") body.customer = customer?.id ?? null;
      else body.new_customer = nc;
      const created = await api<AdminAppointment>("admin/appointments/", { method: "POST", body });
      invalidate("admin/appointments");
      invalidate("admin/dashboard");
      toast(m.appointments.createdOk);
      onCreated?.(created);
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      setGeneral(err instanceof ApiError && err.status === 409 ? m.appointments.conflict : errorMessage(err, m));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={m.appointments.newTitle}
      footer={
        <>
          <Button onClick={onClose}>{m.common.cancel}</Button>
          <Button variant="primary" loading={saving} onClick={submit} disabled={!service || !(start || manual)}>{m.common.create}</Button>
        </>
      }
    >
      {general && <div role="alert" className="mb-5 rounded-lg border border-a-danger/30 bg-a-danger-soft px-4 py-3 text-[0.85rem] text-a-danger">{general}</div>}
      <div className="space-y-6">
        <section>
          <div className="mb-3 inline-flex rounded-lg bg-a-hover p-1">
            {(["existing", "new"] as const).map((k) => (
              <button key={k} type="button" onClick={() => setMode(k)} className={cn("rounded-md px-3 py-1.5 text-[0.8rem] font-medium", mode === k ? "bg-a-panel shadow-sm" : "text-a-muted")}>
                {k === "existing" ? m.appointments.existingCustomer : m.appointments.newCustomer}
              </button>
            ))}
          </div>
          {mode === "existing" ? (
            customer ? (
              <div className="flex items-center justify-between rounded-lg border border-a-line px-3 py-2.5">
                <span className="flex items-center gap-3">
                  <Avatar name={customer.full_name} size={30} />
                  <span>
                    <span className="block text-[0.85rem] font-medium">{customer.full_name}</span>
                    <span className="block text-[0.75rem] text-a-muted">{customer.phone}</span>
                  </span>
                </span>
                <Button size="sm" variant="ghost" onClick={() => setCustomer(null)}>{m.common.change}</Button>
              </div>
            ) : (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-a-faint" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={m.appointments.searchCustomer} className="pl-9" invalid={!!errors.customer} />
                {q.length >= 2 && found && (
                  <ul className="mt-1.5 max-h-56 overflow-y-auto rounded-lg border border-a-line bg-a-panel p-1 shadow-sm">
                    {found.results.length === 0 && <li className="px-3 py-2 text-[0.8rem] text-a-faint">{m.common.noResults}</li>}
                    {found.results.map((c) => (
                      <li key={c.id}>
                        <button type="button" onClick={() => setCustomer(c)} className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-[0.82rem] hover:bg-a-hover">
                          <span>{c.full_name}</span><span className="text-a-faint tabular">{c.phone}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {errors.customer && <p className="mt-1.5 text-[0.78rem] text-a-danger">{errors.customer}</p>}
              </div>
            )
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={m.appointments.fullName} error={errors["new_customer.full_name"]}><Input value={nc.full_name} onChange={(e) => setNc({ ...nc, full_name: e.target.value })} /></Field>
              <Field label={m.common.phone} error={errors["new_customer.phone"]}><Input type="tel" value={nc.phone} onChange={(e) => setNc({ ...nc, phone: e.target.value })} /></Field>
              <Field label={m.common.email} optional error={errors["new_customer.email"]}><Input type="email" value={nc.email} onChange={(e) => setNc({ ...nc, email: e.target.value })} /></Field>
            </div>
          )}
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          <Field label={m.appointments.service} error={errors.service}>
            <Select value={service ?? ""} onChange={(e) => { setService(e.target.value ? Number(e.target.value) : null); setStart(null); }}>
              <option value="">{m.common.select}</option>
              {(services ?? []).filter((s) => s.is_active).map((s) => (
                <option key={s.id} value={s.id}>{tr(s.name)} · {s.duration_minutes} {m.common.minutesShort}</option>
              ))}
            </Select>
          </Field>
          <Field label={m.appointments.specialist} error={errors.employee}>
            <Select value={employee ?? ""} onChange={(e) => { setEmployee(e.target.value ? Number(e.target.value) : null); setStart(null); }}>
              <option value="">{m.appointments.anySpecialist}</option>
              {eligible.map((e) => <option key={e.id} value={e.id}>{tr(e.name)}</option>)}
            </Select>
          </Field>
          <Field label={m.common.date} error={errors.start_at}>
            <Input type="date" value={day} onChange={(e) => { setDay(e.target.value); setStart(null); }} />
          </Field>
          <Field label={m.appointments.manualTime}>
            <Input type="time" value={manual} onChange={(e) => { setManual(e.target.value); setStart(null); }} />
          </Field>
          <div className="sm:col-span-2">
            <p className="mb-1.5 text-[0.8rem] font-medium">{m.appointments.pickTime}</p>
            <SlotPicker service={service} employee={employee} day={day} value={start} onChange={(iso, emps) => { setStart(iso); setManual(""); if (!employee && emps.length === 1) setEmployee(emps[0]); }} />
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          <Field label={m.common.status}>
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              {["confirmed", "pending", "completed"].map((s) => <option key={s} value={s}>{m.status[s as "confirmed"]}</option>)}
            </Select>
          </Field>
          <Field label={m.appointments.source}>
            <Select value={source} onChange={(e) => setSource(e.target.value)}>
              {["admin", "phone", "walk_in"].map((s) => <option key={s} value={s}>{m.source[s as "admin"]}</option>)}
            </Select>
          </Field>
          <Field label={m.appointments.price} hint={m.appointments.priceHint} error={errors.price}>
            <Input type="number" min={0} step={0.01} value={price} onChange={(e) => setPrice(e.target.value)} placeholder={svc ? svc.promo_price ?? svc.price : ""} />
          </Field>
          <Field label={m.appointments.internalNote} className="sm:col-span-3">
            <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="space-y-3 sm:col-span-3">
            <Switch checked={override} onChange={setOverride} label={m.appointments.override} hint={m.appointments.overrideHint} />
            <Switch checked={notify} onChange={setNotify} label={m.appointments.notifyCustomer} />
          </div>
        </section>
      </div>
    </Modal>
  );
}

/* --------------------------------------------------------------- drawer */
export function AppointmentDrawer({
  id, onClose, onChanged,
}: {
  id: string | null;
  onClose: () => void;
  onChanged?: (a: AdminAppointment) => void;
}) {
  const { m, locale } = useAdminI18n();
  const tr = useTr();
  const { can } = useAuth();
  const { toast, confirm } = useFeedback();
  const salon = useSalon();
  const { data: appt, loading, error, mutate, reload } = useResource<AdminAppointment>(id ? `admin/appointments/${id}/` : null);
  const { data: payments, reload: reloadPayments } = useResource<Paginated<Payment>>(id && can("payments.manage") ? "admin/payments/" : null, { appointment: id ?? undefined });
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [resched, setResched] = useState(false);
  const [paying, setPaying] = useState(false);

  useEffect(() => setNote(appt?.internal_note ?? ""), [appt?.id, appt?.internal_note]);

  const manage = can("appointments.manage");
  const setStatus = async (status: string, opts: { reason?: string } = {}) => {
    if (!appt) return;
    setBusy(status);
    try {
      const updated = await api<AdminAppointment>(`admin/appointments/${appt.id}/status/`, { method: "POST", body: { status, reason: opts.reason ?? "", notify_customer: true } });
      mutate(updated);
      invalidate("admin/appointments");
      invalidate("admin/dashboard");
      onChanged?.(updated);
      toast(m.appointments.statusChanged);
    } catch (err) {
      toast(errorMessage(err, m), "error");
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    const ok = await confirm({ title: m.appointments.cancelTitle, text: m.appointments.cancelText, danger: true, confirmLabel: m.appointments.cancel });
    if (ok) await setStatus("cancelled", { reason: "" });
  };

  const saveNote = async () => {
    if (!appt) return;
    setBusy("note");
    try {
      const updated = await api<AdminAppointment>(`admin/appointments/${appt.id}/`, { method: "PATCH", body: { internal_note: note } });
      mutate(updated);
      toast(m.common.saved);
    } catch (err) {
      toast(errorMessage(err, m), "error");
    } finally {
      setBusy(null);
    }
  };

  const status = appt?.status;
  const paid = Number(appt?.paid_total ?? 0);
  const dur = appt ? Math.round((new Date(appt.end_at).getTime() - new Date(appt.start_at).getTime()) / 60000) : 0;

  return (
    <Drawer
      open={!!id}
      onClose={onClose}
      title={appt ? <span className="flex items-center gap-2.5">{m.appointments.reference} <span className="font-mono tracking-wider">{appt.reference}</span><StatusBadge status={appt.status} /></span> : m.common.loading}
      footer={appt && (
        <div className="flex w-full flex-wrap gap-2">
          {status === "pending" && (can("appointments.manage") || can("appointments.update_own_status")) && (
            <Button variant="primary" icon={<Check className="size-4" />} loading={busy === "confirmed"} onClick={() => setStatus("confirmed")}>{m.appointments.confirm}</Button>
          )}
          {(status === "confirmed" || (status === "pending" && manage)) && (
            <Button variant={status === "confirmed" ? "primary" : "secondary"} icon={<CheckCircle2 className="size-4" />} loading={busy === "completed"} onClick={() => setStatus("completed")}>{m.appointments.complete}</Button>
          )}
          {status === "confirmed" && <Button icon={<UserX className="size-4" />} loading={busy === "no_show"} onClick={() => setStatus("no_show")}>{m.appointments.noShow}</Button>}
          {manage && (status === "pending" || status === "confirmed") && (
            <Button variant="ghost" className="text-a-danger" icon={<Ban className="size-4" />} onClick={cancel}>{m.appointments.cancel}</Button>
          )}
          {manage && (status === "cancelled" || status === "no_show") && (
            <Button icon={<RotateCcw className="size-4" />} loading={busy === "restore"} onClick={() => setStatus("confirmed")}>{m.appointments.reopen}</Button>
          )}
        </div>
      )}
    >
      {loading && !appt ? (
        <LoadingRows rows={6} />
      ) : error ? (
        <p className="p-6 text-a-danger">{errorMessage(error, m)}</p>
      ) : appt ? (
        <div className="divide-y divide-a-line">
          <section className="space-y-4 p-5">
            <div>
              <p className="text-[1.15rem] font-semibold">{salon.dateLabel(appt.start_at, true)}</p>
              <p className="mt-0.5 text-a-muted tabular">{salon.time(appt.start_at)} – {salon.time(appt.end_at)} · {dur} {m.common.minutesShort}</p>
            </div>
            <dl className="grid grid-cols-2 gap-4 text-[0.85rem]">
              <div>
                <dt className="text-[0.75rem] text-a-faint">{m.appointments.service}</dt>
                <dd className="mt-0.5 font-medium">{tr(appt.service.name)}</dd>
              </div>
              <div>
                <dt className="text-[0.75rem] text-a-faint">{m.appointments.specialist}</dt>
                <dd className="mt-0.5 flex items-center gap-2 font-medium"><span className="size-2.5 rounded-full" style={{ background: appt.employee.color }} />{tr(appt.employee.name)}</dd>
              </div>
              <div>
                <dt className="text-[0.75rem] text-a-faint">{m.appointments.price}</dt>
                <dd className="mt-0.5 font-medium tabular">
                  {appt.original_price !== appt.price && <s className="mr-1.5 text-a-faint">{salon.money(appt.original_price)}</s>}
                  {salon.money(appt.price)}
                </dd>
              </div>
              <div>
                <dt className="text-[0.75rem] text-a-faint">{m.appointments.paid}</dt>
                <dd className="mt-0.5">
                  {paid > 0 ? <Badge tone="success">{salon.money(appt.paid_total)}</Badge> : <Badge>{m.appointments.unpaid}</Badge>}
                </dd>
              </div>
            </dl>
            {manage && (appt.status === "pending" || appt.status === "confirmed") && (
              <Button size="sm" icon={<CalendarClock className="size-4" />} onClick={() => setResched(true)}>{m.appointments.reschedule}</Button>
            )}
          </section>

          <section className="p-5">
            <h3 className="mb-3 text-[0.75rem] font-semibold uppercase tracking-wide text-a-faint">{m.appointments.customer}</h3>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <Avatar name={appt.customer.full_name} size={36} />
                <div>
                  <p className="font-medium">{appt.contact_name || appt.customer.full_name}</p>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[0.8rem] text-a-muted">
                    <a href={`tel:${appt.contact_phone || appt.customer.phone}`} className="flex items-center gap-1.5 hover:text-a-text"><Phone className="size-3.5" />{appt.contact_phone || appt.customer.phone}</a>
                    {(appt.contact_email || appt.customer.email) && <a href={`mailto:${appt.contact_email || appt.customer.email}`} className="flex items-center gap-1.5 hover:text-a-text"><Mail className="size-3.5" />{appt.contact_email || appt.customer.email}</a>}
                  </div>
                </div>
              </div>
              {can("customers.view") && (
                <Link href={`/${locale}/admin/customers/${appt.customer.id}`} className="flex shrink-0 items-center gap-1 text-[0.8rem] text-a-accent hover:underline">
                  {m.appointments.openCustomer}<ExternalLink className="size-3.5" />
                </Link>
              )}
            </div>
            {appt.customer_note && (
              <div className="mt-4 rounded-lg bg-a-hover px-3.5 py-3 text-[0.85rem]">
                <p className="mb-1 text-[0.72rem] font-medium text-a-faint">{m.appointments.customerNote}</p>
                <p className="whitespace-pre-line">{appt.customer_note}</p>
              </div>
            )}
          </section>

          {(manage || can("appointments.update_own_status")) && (
            <section className="p-5">
              <Field label={m.appointments.internalNote} hint={m.appointments.internalNoteHint}>
                <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} disabled={!manage} />
              </Field>
              {manage && note !== (appt.internal_note ?? "") && (
                <Button size="sm" variant="primary" className="mt-2" loading={busy === "note"} onClick={saveNote}>{m.common.save}</Button>
              )}
            </section>
          )}

          {can("payments.manage") && (
            <section className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-[0.75rem] font-semibold uppercase tracking-wide text-a-faint">{m.appointments.payments}</h3>
                {appt.status !== "cancelled" && <Button size="sm" icon={<CreditCard className="size-3.5" />} onClick={() => setPaying(true)}>{m.appointments.recordPayment}</Button>}
              </div>
              {payments?.results.length ? (
                <ul className="space-y-2">
                  {payments.results.map((p) => (
                    <li key={p.id} className="flex items-center justify-between rounded-lg border border-a-line px-3 py-2 text-[0.82rem]">
                      <span>{m.appointments.methods[p.method as "cash"] ?? p.method} · <span className="text-a-faint">{salon.dateLabel(p.paid_at)} {salon.time(p.paid_at)}</span></span>
                      <span className="font-medium tabular">{salon.money(p.amount)}{Number(p.tip_amount) > 0 && <span className="text-a-faint"> + {salon.money(p.tip_amount)}</span>}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[0.82rem] text-a-faint">{m.appointments.noPayments}</p>
              )}
            </section>
          )}

          <section className="p-5 text-[0.8rem] text-a-muted">
            <h3 className="mb-3 text-[0.75rem] font-semibold uppercase tracking-wide text-a-faint">{m.appointments.timeline}</h3>
            <ul className="space-y-1.5">
              <li>{m.appointments.createdAt}: {salon.dateLabel(appt.created_at)} {salon.time(appt.created_at)} · {m.source[appt.source]}{appt.created_by_name && ` · ${appt.created_by_name}`}</li>
              {appt.confirmed_at && <li>{m.appointments.confirmedAt}: {salon.dateLabel(appt.confirmed_at)} {salon.time(appt.confirmed_at)}</li>}
              {appt.completed_at && <li>{m.appointments.completedAt}: {salon.dateLabel(appt.completed_at)} {salon.time(appt.completed_at)}</li>}
              {appt.cancelled_at && <li>{m.appointments.cancelledAt}: {salon.dateLabel(appt.cancelled_at)} {salon.time(appt.cancelled_at)}{appt.cancelled_by && ` · ${appt.cancelled_by}`}{appt.cancellation_reason && ` — ${appt.cancellation_reason}`}</li>}
            </ul>
          </section>
        </div>
      ) : null}

      {appt && <RescheduleModal appt={appt} open={resched} onClose={() => setResched(false)} onDone={(a) => { mutate(a); onChanged?.(a); invalidate("admin/appointments"); }} />}
      {appt && (
        <PaymentModal
          appt={appt}
          open={paying}
          onClose={() => setPaying(false)}
          onDone={() => { void reloadPayments(); void reload(); invalidate("admin/dashboard"); }}
        />
      )}
    </Drawer>
  );
}

function RescheduleModal({ appt, open, onClose, onDone }: { appt: AdminAppointment; open: boolean; onClose: () => void; onDone: (a: AdminAppointment) => void }) {
  const { m } = useAdminI18n();
  const tr = useTr();
  const { toast } = useFeedback();
  const salon = useSalon();
  const { data: employees } = useResource<AdminEmployee[]>(open ? "admin/employees/" : null);
  const [employee, setEmployee] = useState(appt.employee.id);
  const [day, setDay] = useState(salon.day(appt.start_at));
  const [start, setStart] = useState<string | null>(null);
  const [manual, setManual] = useState("");
  const [override, setOverride] = useState(false);
  const [notify, setNotify] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setEmployee(appt.employee.id);
      setDay(salon.day(appt.start_at));
      setStart(null);
      setManual(salon.time(appt.start_at));
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const startAt = start ?? zonedISO(day, manual, salon.tz);
      const updated = await api<AdminAppointment>(`admin/appointments/${appt.id}/`, {
        method: "PATCH",
        body: { start_at: startAt, employee, override_schedule: override, notify_customer: notify },
      });
      toast(m.appointments.updated);
      onDone(updated);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? m.appointments.conflict : errorMessage(err, m));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={m.appointments.rescheduleTitle} footer={<><Button onClick={onClose}>{m.common.cancel}</Button><Button variant="primary" loading={saving} onClick={save}>{m.common.save}</Button></>}>
      {error && <div role="alert" className="mb-4 rounded-lg bg-a-danger-soft px-4 py-3 text-[0.85rem] text-a-danger">{error}</div>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={m.appointments.specialist}>
          <Select value={employee} onChange={(e) => { setEmployee(Number(e.target.value)); setStart(null); }}>
            {(employees ?? []).filter((e) => e.is_active).map((e) => <option key={e.id} value={e.id}>{tr(e.name)}</option>)}
          </Select>
        </Field>
        <Field label={m.common.date}><Input type="date" value={day} onChange={(e) => { setDay(e.target.value); setStart(null); }} /></Field>
        <Field label={m.appointments.manualTime}><Input type="time" value={manual} onChange={(e) => { setManual(e.target.value); setStart(null); }} /></Field>
        <div className="sm:col-span-3">
          <p className="mb-1.5 text-[0.8rem] font-medium">{m.appointments.pickTime}</p>
          <SlotPicker service={appt.service.id} employee={employee} day={day} value={start} onChange={(iso) => { setStart(iso); setManual(salon.time(iso)); }} />
        </div>
        <div className="space-y-3 sm:col-span-3">
          <Switch checked={override} onChange={setOverride} label={m.appointments.override} hint={m.appointments.overrideHint} />
          <Switch checked={notify} onChange={setNotify} label={m.appointments.notifyCustomer} />
        </div>
      </div>
    </Modal>
  );
}

function PaymentModal({ appt, open, onClose, onDone }: { appt: AdminAppointment; open: boolean; onClose: () => void; onDone: () => void }) {
  const { m } = useAdminI18n();
  const { toast } = useFeedback();
  const due = Math.max(0, Number(appt.price) - Number(appt.paid_total));
  const [amount, setAmount] = useState(String(due || appt.price));
  const [tip, setTip] = useState("0");
  const [method, setMethod] = useState("card");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open) {
      setAmount(String(due || appt.price));
      setTip("0");
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = async () => {
    setSaving(true);
    try {
      await api("admin/payments/", { method: "POST", body: { appointment: appt.id, amount, tip_amount: tip || "0", method } });
      toast(m.appointments.paymentRecorded);
      onDone();
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} size="sm" title={m.appointments.paymentTitle} footer={<><Button onClick={onClose}>{m.common.cancel}</Button><Button variant="primary" loading={saving} onClick={save}>{m.common.save}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={m.appointments.amount} error={errors.amount}><Input type="number" min={0} step={0.01} value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label={m.appointments.tip} error={errors.tip_amount}><Input type="number" min={0} step={0.01} value={tip} onChange={(e) => setTip(e.target.value)} /></Field>
        <Field label={m.appointments.method} className="sm:col-span-2">
          <Select value={method} onChange={(e) => setMethod(e.target.value)}>
            {Object.entries(m.appointments.methods).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}
