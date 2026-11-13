"use client";

import { ArrowLeft, CalendarPlus, Mail, Pencil, Phone } from "lucide-react";
import Link from "next/link";
import { use, useState } from "react";

import { AppointmentDrawer, NewAppointmentModal } from "@/components/admin/appointments";
import { useAuth } from "@/components/admin/AuthProvider";
import { useResource } from "@/components/admin/hooks";
import { useSalon } from "@/components/admin/SalonContext";
import { customerFields } from "@/components/admin/forms";
import { FormModal } from "@/components/admin/SchemaForm";
import { Avatar, Button, Card, CardHeader, EmptyState, ErrorState, LoadingRows, StatusBadge, useTr } from "@/components/admin/ui";
import { useAdminI18n } from "@/i18n/client";
import { api } from "@/lib/admin-api";
import type { AdminAppointment, AdminCustomer } from "@/lib/admin-types";


export default function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { m, locale } = useAdminI18n();
  const tr = useTr();
  const { can } = useAuth();
  const salon = useSalon();
  const { data: c, error, loading, mutate, reload } = useResource<AdminCustomer>(`admin/customers/${id}/`);
  const { data: history, reload: reloadHistory } = useResource<AdminAppointment[]>(`admin/customers/${id}/history/`);
  const [editing, setEditing] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [booking, setBooking] = useState(false);

  if (error) return <Card><ErrorState error={error} onRetry={reload} /></Card>;
  if (loading || !c) return <Card padded={false}><LoadingRows rows={6} /></Card>;

  return (
    <>
      <Link href={`/${locale}/admin/customers`} className="mb-4 inline-flex items-center gap-1.5 text-[0.82rem] text-a-muted hover:text-a-text"><ArrowLeft className="size-4" />{m.customers.title}</Link>
      <div className="grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="space-y-5">
          <Card>
            <div className="flex items-start justify-between">
              <Avatar name={c.full_name} size={56} />
              <div className="flex gap-1">
                {can("customers.manage") && <Button size="sm" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(true)}>{m.common.edit}</Button>}
              </div>
            </div>
            <h1 className="mt-4 text-[1.3rem] font-semibold">{c.full_name}</h1>
            <div className="mt-3 space-y-1.5 text-[0.85rem]">
              <a href={`tel:${c.phone}`} className="flex items-center gap-2 text-a-muted hover:text-a-text"><Phone className="size-4" />{c.phone}</a>
              {c.email && <a href={`mailto:${c.email}`} className="flex items-center gap-2 text-a-muted hover:text-a-text"><Mail className="size-4" />{c.email}</a>}
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-a-line pt-5 text-[0.82rem]">
              <div><dt className="text-a-faint">{m.customers.visits}</dt><dd className="mt-0.5 text-[1.2rem] font-semibold">{c.completed_appointments ?? 0}</dd></div>
              <div><dt className="text-a-faint">{m.customers.spent}</dt><dd className="mt-0.5 text-[1.2rem] font-semibold">{salon.money(c.total_spent ?? 0)}</dd></div>
              <div><dt className="text-a-faint">{m.customers.lastVisit}</dt><dd className="mt-0.5">{c.last_visit ? salon.dateLabel(c.last_visit) : m.customers.never}</dd></div>
              <div><dt className="text-a-faint">{m.customers.since}</dt><dd className="mt-0.5">{salon.dateLabel(c.created_at)}</dd></div>
            </dl>
          </Card>
          <Card>
            <CardHeader title={m.customers.notes} />
            <p className="whitespace-pre-line text-[0.85rem] text-a-muted">{c.notes || "—"}</p>
          </Card>
        </div>
        <Card padded={false}>
          <div className="p-5 pb-2">
            <CardHeader
              title={m.customers.history}
              action={can("appointments.manage") && <Button size="sm" variant="primary" icon={<CalendarPlus className="size-3.5" />} onClick={() => setBooking(true)}>{m.appointments.new}</Button>}
            />
          </div>
          {!history ? <LoadingRows rows={5} /> : !history.length ? <EmptyState title={m.customers.noHistory} /> : (
            <ul className="divide-y divide-a-line">
              {history.map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => setOpenId(a.id)} className="flex w-full items-center gap-4 px-5 py-3 text-left hover:bg-a-hover">
                    <span className="w-36 shrink-0">
                      <span className="block text-[0.84rem] font-medium">{salon.dateLabel(a.start_at)}</span>
                      <span className="text-[0.76rem] text-a-muted tabular">{salon.time(a.start_at)}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[0.85rem]">{tr(a.service.name)}</span>
                      <span className="flex items-center gap-1.5 text-[0.76rem] text-a-muted"><span className="size-2 rounded-full" style={{ background: a.employee.color }} />{tr(a.employee.name)}</span>
                    </span>
                    <span className="text-[0.84rem] tabular">{salon.money(a.price)}</span>
                    <StatusBadge status={a.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <FormModal
        open={editing}
        onClose={() => setEditing(false)}
        title={m.customers.profile}
        fields={customerFields(m)}
        source={c as unknown as Record<string, unknown>}
        onSubmit={(payload) => api<AdminCustomer>(`admin/customers/${c.id}/`, { method: "PATCH", body: payload })}
        onSaved={(updated) => mutate({ ...c, ...updated })}
      />
      <AppointmentDrawer id={openId} onClose={() => setOpenId(null)} onChanged={() => void reloadHistory()} />
      <NewAppointmentModal open={booking} preset={{ customer: c }} onClose={() => setBooking(false)} onCreated={() => void reloadHistory()} />
    </>
  );
}
