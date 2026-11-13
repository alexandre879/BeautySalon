"use client";

import { ArrowDownRight, ArrowUpRight, CalendarDays, CalendarPlus, Clock, Lock, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { AppointmentDrawer, NewAppointmentModal } from "@/components/admin/appointments";
import { useAuth } from "@/components/admin/AuthProvider";
import { Columns, RankedBars } from "@/components/admin/charts";
import { useResource } from "@/components/admin/hooks";
import { useSalon } from "@/components/admin/SalonContext";
import { Avatar, Button, Card, CardHeader, EmptyState, ErrorState, Skeleton, StatusBadge, useTr } from "@/components/admin/ui";
import { useAdminI18n } from "@/i18n/client";
import { longDate, MONTHS } from "@/i18n/format";
import type { AdminAppointment } from "@/lib/admin-types";
import type { Translated } from "@/lib/types";
import { cn } from "@/lib/cn";

type Dashboard = {
  timezone: string;
  today: string;
  counts: { total: number; today: number; upcoming: number; pending: number; completed: number; cancelled: number; no_show: number; month: number; customers: number; new_customers_month: number };
  today_appointments: AdminAppointment[];
  recent_bookings: AdminAppointment[];
  popular_services: { id: number; name: Translated; count: number }[];
  top_specialists: { id: number; name: Translated; color: string; count: number }[];
  currency: string;
  revenue: null | {
    today: string; week: string; month: string; previous_week_same_period: string; previous_month_same_period: string;
    last_14_days: { date: string; revenue: string }[];
  };
};

function Delta({ current, previous, label }: { current: number; previous: number; label: string }) {
  if (!previous) return <p className="mt-2 text-[0.75rem] text-a-faint">{label}</p>;
  const pct = ((current - previous) / previous) * 100;
  const up = pct >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <p className={cn("mt-2 flex items-center gap-1 text-[0.78rem]", up ? "text-a-success" : "text-a-danger")}>
      <Icon className="size-3.5" aria-hidden />
      <span className="font-medium tabular">{up ? "+" : ""}{pct.toFixed(1)}%</span>
      <span className="text-a-faint">{label}</span>
    </p>
  );
}

export default function DashboardPage() {
  const { m, locale, fmt, plural } = useAdminI18n();
  const tr = useTr();
  const router = useRouter();
  const { me, can } = useAuth();
  const salon = useSalon();
  const allowed = can("dashboard.view") && !!me.active;
  const { data, loading, error, reload } = useResource<Dashboard>(allowed ? "admin/dashboard/" : null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!allowed) router.replace(`/${locale}/admin/${!me.active && me.user.is_superadmin ? "platform" : "calendar"}`);
  }, [allowed, router, locale, me.active, me.user.is_superadmin]);
  if (!allowed) return null;

  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: salon.tz }).format(new Date()));
  const greeting = hour < 12 ? m.dashboard.morning : hour < 18 ? m.dashboard.afternoon : m.dashboard.evening;
  const firstName = (me.user.full_name || "").split(" ")[0];
  const shortDay = (d: string) => `${Number(d.slice(8))} ${MONTHS[locale][Number(d.slice(5, 7)) - 1].slice(0, 3)}`;

  return (
    <>
      <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[0.85rem] text-a-muted">{data ? longDate(locale, data.today, true) : " "}</p>
          <h1 className="mt-1 text-[1.6rem] font-semibold tracking-tight">{greeting}{firstName && `, ${firstName}`}</h1>
        </div>
        <div className="flex gap-2">
          <Link href={`/${locale}/admin/calendar`}><Button icon={<CalendarDays className="size-4" />}>{m.dashboard.openCalendar}</Button></Link>
          {can("appointments.manage") && <Button variant="primary" icon={<CalendarPlus className="size-4" />} onClick={() => setCreating(true)}>{m.calendar.newAppointment}</Button>}
        </div>
      </div>

      {error ? (
        <Card><ErrorState error={error} onRetry={reload} /></Card>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: m.dashboard.todayAppointments, value: data?.counts.today, icon: CalendarDays },
              { label: m.dashboard.upcoming, value: data?.counts.upcoming, icon: Clock },
              { label: m.dashboard.pending, value: data?.counts.pending, icon: Clock, href: `/${locale}/admin/appointments?status=pending`, warn: (data?.counts.pending ?? 0) > 0 },
              { label: m.dashboard.customers, value: data?.counts.customers, icon: Users, sub: data ? fmt(m.dashboard.newThisMonth, { n: data.counts.new_customers_month }) : undefined },
            ].map((tile) => {
              const body = (
                <Card className={cn("h-full transition-colors", tile.href && "hover:border-a-line-strong")}>
                  <div className="flex items-start justify-between">
                    <p className="text-[0.78rem] font-medium text-a-muted">{tile.label}</p>
                    <tile.icon className={cn("size-4", tile.warn ? "text-a-warning" : "text-a-faint")} aria-hidden />
                  </div>
                  {loading && !data ? <Skeleton className="mt-3 h-8 w-16" /> : <p className="mt-2 text-[1.75rem] font-semibold leading-none tracking-tight">{tile.value ?? 0}</p>}
                  {tile.sub && <p className="mt-2 text-[0.75rem] text-a-faint">{tile.sub}</p>}
                </Card>
              );
              return tile.href ? <Link key={tile.label} href={tile.href}>{body}</Link> : <div key={tile.label}>{body}</div>;
            })}
          </div>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Card>
              {data?.revenue ? (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-6">
                    <div>
                      <p className="text-[0.8rem] font-medium text-a-muted">{m.dashboard.revenueMonth}</p>
                      <p className="mt-2 text-[2.6rem] font-semibold leading-none tracking-tight">{salon.money(data.revenue.month)}</p>
                      <Delta current={Number(data.revenue.month)} previous={Number(data.revenue.previous_month_same_period)} label={m.dashboard.vsPrevious} />
                    </div>
                    <dl className="flex gap-8 text-right">
                      <div>
                        <dt className="text-[0.75rem] text-a-muted">{m.dashboard.revenueWeek}</dt>
                        <dd className="mt-1 text-[1.15rem] font-semibold">{salon.money(data.revenue.week)}</dd>
                      </div>
                      <div>
                        <dt className="text-[0.75rem] text-a-muted">{m.dashboard.revenueToday}</dt>
                        <dd className="mt-1 text-[1.15rem] font-semibold">{salon.money(data.revenue.today)}</dd>
                      </div>
                    </dl>
                  </div>
                  <p className="mb-2 mt-6 text-[0.8rem] font-medium text-a-muted">{m.dashboard.revenue14}</p>
                  <Columns
                    data={data.revenue.last_14_days.map((d) => ({ date: d.date, revenue: Number(d.revenue) }))}
                    x="date"
                    y="revenue"
                    label={m.dashboard.revenue14}
                    formatX={shortDay}
                    formatY={(v) => salon.money(v)}
                    height={200}
                  />
                </>
              ) : loading && !data ? (
                <Skeleton className="h-72 w-full" />
              ) : (
                <EmptyState icon={<Lock className="size-5" />} title={m.dashboard.revenueHidden} />
              )}
            </Card>

            <Card padded={false}>
              <div className="p-5 pb-3"><CardHeader title={m.dashboard.todaySchedule} action={<Link href={`/${locale}/admin/calendar`} className="text-[0.8rem] text-a-accent hover:underline">{m.dashboard.openCalendar}</Link>} /></div>
              {loading && !data ? (
                <div className="space-y-2 px-5 pb-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div>
              ) : !data?.today_appointments.length ? (
                <EmptyState icon={<CalendarDays className="size-5" />} title={m.dashboard.nothingToday} />
              ) : (
                <ul className="max-h-[360px] overflow-y-auto px-2 pb-2">
                  {data.today_appointments.map((a) => (
                    <li key={a.id}>
                      <button type="button" onClick={() => setOpenId(a.id)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-a-hover">
                        <span className="w-12 shrink-0 text-[0.82rem] font-semibold tabular">{salon.time(a.start_at)}</span>
                        <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: a.employee.color }} aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[0.85rem] font-medium">{a.customer.full_name}</span>
                          <span className="block truncate text-[0.75rem] text-a-muted">{tr(a.service.name)} · {tr(a.employee.name)}</span>
                        </span>
                        <StatusBadge status={a.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <Card padded={false} className="lg:col-span-1">
              <div className="p-5 pb-3"><CardHeader title={m.dashboard.recentBookings} /></div>
              {!data?.recent_bookings.length ? (
                <EmptyState title={m.dashboard.noBookings} />
              ) : (
                <ul className="px-2 pb-2">
                  {data.recent_bookings.map((a) => (
                    <li key={a.id}>
                      <button type="button" onClick={() => setOpenId(a.id)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-a-hover">
                        <Avatar name={a.customer.full_name} size={30} color={a.employee.color} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[0.82rem] font-medium">{a.customer.full_name}</span>
                          <span className="block truncate text-[0.74rem] text-a-muted">{tr(a.service.name)} · {salon.dateLabel(a.start_at)} {salon.time(a.start_at)}</span>
                        </span>
                        <span className="text-[0.7rem] text-a-faint">{m.source[a.source]}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card>
              <CardHeader title={m.dashboard.popularServices} description={m.dashboard.last30} />
              <RankedBars
                items={(data?.popular_services ?? []).map((s) => ({ id: s.id, label: tr(s.name), value: s.count }))}
                format={(v) => plural(v, m.dashboard.bookings)}
                empty={m.dashboard.noBookings}
              />
            </Card>
            <Card>
              <CardHeader title={m.dashboard.topSpecialists} description={m.dashboard.last30} />
              <RankedBars
                items={(data?.top_specialists ?? []).map((s) => ({ id: s.id, label: tr(s.name), value: s.count, marker: s.color }))}
                format={(v) => plural(v, m.dashboard.bookings)}
                empty={m.dashboard.noBookings}
              />
            </Card>
          </div>
        </div>
      )}

      <AppointmentDrawer id={openId} onClose={() => setOpenId(null)} onChanged={() => void reload()} />
      <NewAppointmentModal open={creating} onClose={() => setCreating(false)} onCreated={() => void reload()} />
    </>
  );
}
