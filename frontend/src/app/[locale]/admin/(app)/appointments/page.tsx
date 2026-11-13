"use client";

import { CalendarPlus, ClipboardList, Search } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { AppointmentDrawer, NewAppointmentModal } from "@/components/admin/appointments";
import { useAuth } from "@/components/admin/AuthProvider";
import { useDebounced, useResource } from "@/components/admin/hooks";
import { useSalon } from "@/components/admin/SalonContext";
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, Input, LoadingRows, PageHeader, Select, StatusBadge, useTr } from "@/components/admin/ui";
import { useAdminI18n } from "@/i18n/client";
import type { AdminAppointment, AdminEmployee, Paginated } from "@/lib/admin-types";
import { cn } from "@/lib/cn";

function AppointmentsInner() {
  const { m, fmt } = useAdminI18n();
  const tr = useTr();
  const { can } = useAuth();
  const salon = useSalon();
  const params = useSearchParams();
  const [status, setStatus] = useState(params.get("status") ?? "");
  const [employee, setEmployee] = useState("");
  const [when, setWhen] = useState<"upcoming" | "past" | "all">(params.get("status") === "pending" ? "upcoming" : "upcoming");
  const [search, setSearch] = useState("");
  const q = useDebounced(search, 300);
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const nowIso = new Date().toISOString();
  const { data: employees } = useResource<AdminEmployee[]>("admin/employees/");
  const { data, loading, error, reload } = useResource<Paginated<AdminAppointment>>("admin/appointments/", {
    page,
    page_size: 30,
    status: status || undefined,
    employee: employee || undefined,
    search: q || undefined,
    start: when === "upcoming" ? nowIso.slice(0, 13) + ":00:00Z" : undefined,
    end: when === "past" ? nowIso.slice(0, 13) + ":00:00Z" : undefined,
    ordering: when === "past" ? "-start_at" : "start_at",
  });

  return (
    <>
      <PageHeader
        title={m.appointments.title}
        actions={can("appointments.manage") && <Button variant="primary" icon={<CalendarPlus className="size-4" />} onClick={() => setCreating(true)}>{m.appointments.new}</Button>}
      />
      <Card padded={false}>
        <div className="flex flex-col gap-2 border-b border-a-line p-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-a-faint" />
            <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={m.appointments.searchPlaceholder} className="pl-9" />
          </div>
          <div className="inline-flex rounded-lg bg-a-hover p-0.5">
            {(["upcoming", "past", "all"] as const).map((k) => (
              <button key={k} type="button" onClick={() => { setWhen(k); setPage(1); }} className={cn("rounded-md px-3 py-1.5 text-[0.8rem] font-medium", when === k ? "bg-a-panel shadow-sm" : "text-a-muted")}>
                {k === "upcoming" ? m.appointments.upcoming : k === "past" ? m.appointments.past : m.common.all}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2 lg:w-[400px]">
            <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
              <option value="">{m.appointments.allStatuses}</option>
              {(["pending", "confirmed", "completed", "cancelled", "no_show"] as const).map((s) => <option key={s} value={s}>{m.status[s]}</option>)}
            </Select>
            <Select value={employee} onChange={(e) => { setEmployee(e.target.value); setPage(1); }}>
              <option value="">{m.appointments.allSpecialists}</option>
              {(employees ?? []).map((e) => <option key={e.id} value={e.id}>{tr(e.name)}</option>)}
            </Select>
          </div>
        </div>
        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : loading && !data ? (
          <LoadingRows rows={8} />
        ) : !data?.results.length ? (
          <EmptyState icon={<ClipboardList className="size-5" />} title={q || status || employee ? m.appointments.emptyFiltered : m.appointments.empty} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-[0.84rem]">
                <thead className="border-b border-a-line text-[0.72rem] uppercase tracking-wide text-a-faint">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">{m.appointments.when}</th>
                    <th className="px-4 py-2.5 font-medium">{m.appointments.customer}</th>
                    <th className="px-4 py-2.5 font-medium">{m.appointments.service}</th>
                    <th className="px-4 py-2.5 font-medium">{m.appointments.specialist}</th>
                    <th className="px-4 py-2.5 font-medium">{m.common.status}</th>
                    <th className="px-4 py-2.5 text-right font-medium">{m.appointments.price}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-a-line">
                  {data.results.map((a) => (
                    <tr key={a.id} onClick={() => setOpenId(a.id)} className="cursor-pointer transition-colors hover:bg-a-hover">
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="block font-medium">{salon.dateLabel(a.start_at)}</span>
                        <span className="text-[0.78rem] text-a-muted tabular">{salon.time(a.start_at)}–{salon.time(a.end_at)} · <span className="font-mono">{a.reference}</span></span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-2.5">
                          <Avatar name={a.customer.full_name} size={28} />
                          <span>
                            <span className="block font-medium">{a.customer.full_name}</span>
                            <span className="text-[0.76rem] text-a-muted tabular">{a.customer.phone}</span>
                          </span>
                        </span>
                      </td>
                      <td className="px-4 py-3">{tr(a.service.name)}</td>
                      <td className="px-4 py-3"><span className="flex items-center gap-2"><span className="size-2 rounded-full" style={{ background: a.employee.color }} />{tr(a.employee.name)}</span></td>
                      <td className="px-4 py-3"><StatusBadge status={a.status} />{a.source === "online" && <Badge className="ml-1.5">{m.source.online}</Badge>}</td>
                      <td className="px-4 py-3 text-right tabular">{salon.money(a.price)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.pages > 1 && (
              <div className="flex items-center justify-between border-t border-a-line px-4 py-3 text-[0.8rem] text-a-muted">
                <span>{fmt(m.common.page, { n: data.page, total: data.pages })}</span>
                <div className="flex gap-2">
                  <Button size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>{m.common.previous}</Button>
                  <Button size="sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>{m.common.next}</Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>
      <AppointmentDrawer id={openId} onClose={() => setOpenId(null)} onChanged={() => void reload()} />
      <NewAppointmentModal open={creating} onClose={() => setCreating(false)} onCreated={() => void reload()} />
    </>
  );
}

export default function AppointmentsPage() {
  return <Suspense><AppointmentsInner /></Suspense>;
}
