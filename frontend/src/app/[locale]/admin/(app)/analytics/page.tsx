"use client";

import { AlertTriangle, ArrowDownRight, ArrowUpRight, Info } from "lucide-react";
import { useMemo, useState } from "react";

import { useAuth } from "@/components/admin/AuthProvider";
import { RankedBars, SegmentedBar, StackedOutcomes, TrendArea } from "@/components/admin/charts";
import { useResource } from "@/components/admin/hooks";
import { useSalon } from "@/components/admin/SalonContext";
import { addDays, todayIn } from "@/components/admin/time";
import { Card, CardHeader, EmptyState, ErrorState, Input, PageHeader, Skeleton, useTr } from "@/components/admin/ui";
import { useAdminI18n } from "@/i18n/client";
import { MONTHS } from "@/i18n/format";
import type { Translated } from "@/lib/types";
import { cn } from "@/lib/cn";

type Analytics = {
  range: { start: string; end: string; granularity: "day" | "week" | "month" };
  currency: string;
  totals: {
    revenue: string; previous_revenue: string; payments: number; average_ticket: string; refunds: string;
    appointments: number; previous_appointments: number; completed: number; cancelled: number; no_show: number;
    cancellation_rate: number; no_show_rate: number; unique_customers: number; new_customers: number;
    returning_customers: number; retention_rate: number | null; completed_without_payment: number;
  };
  series: { period: string; revenue: string; payments: number; appointments: number; completed: number; cancelled: number; no_show: number }[];
  revenue_by_service: { id: number | null; name: Translated | null; revenue: string; count: number }[];
  revenue_by_specialist: { id: number | null; name: Translated | null; color: string | null; revenue: string; count: number }[];
  popular_services: { id: number; name: Translated; count: number }[];
};

type Preset = "d7" | "d30" | "d90" | "m12" | "custom";

function Kpi({ label, value, current, previous, sub, invert }: { label: string; value: string; current?: number; previous?: number; sub?: string; invert?: boolean }) {
  const { m } = useAdminI18n();
  let delta: React.ReactNode = sub ? <p className="mt-2 text-[0.75rem] text-a-faint">{sub}</p> : null;
  if (current !== undefined && previous) {
    const pct = ((current - previous) / previous) * 100;
    const good = invert ? pct <= 0 : pct >= 0;
    const Icon = pct >= 0 ? ArrowUpRight : ArrowDownRight;
    delta = (
      <p className={cn("mt-2 flex items-center gap-1 text-[0.75rem]", good ? "text-a-success" : "text-a-danger")}>
        <Icon className="size-3.5" aria-hidden /><span className="font-medium tabular">{pct >= 0 ? "+" : ""}{pct.toFixed(1)}%</span>
        <span className="text-a-faint">{m.analytics.vsPrevious}</span>
      </p>
    );
  }
  return (
    <Card>
      <p className="text-[0.78rem] font-medium text-a-muted">{label}</p>
      <p className="mt-2 text-[1.6rem] font-semibold leading-none tracking-tight">{value}</p>
      {delta}
    </Card>
  );
}

export default function AnalyticsPage() {
  const { m, locale, fmt } = useAdminI18n();
  const tr = useTr();
  const { can } = useAuth();
  const salon = useSalon();
  const [preset, setPreset] = useState<Preset>("d30");
  const today = todayIn(salon.tz);
  const [custom, setCustom] = useState({ start: addDays(today, -29), end: today });
  const range = useMemo(() => {
    if (preset === "custom") return custom;
    const days = { d7: 7, d30: 30, d90: 90, m12: 365 }[preset];
    return { start: addDays(today, -(days - 1)), end: today };
  }, [preset, custom, today]);
  const { data, error, loading, reload } = useResource<Analytics>(can("analytics.view") ? "admin/analytics/" : null, range);

  if (!can("analytics.view")) return <Card><EmptyState title={m.common.forbidden} /></Card>;

  const g = data?.range.granularity ?? "day";
  const fmtPeriod = (p: string) => {
    const mo = MONTHS[locale][Number(p.slice(5, 7)) - 1];
    if (g === "month") return `${mo.slice(0, 3)} ${p.slice(2, 4)}`;
    return `${Number(p.slice(8))} ${mo.slice(0, 3)}`;
  };
  const t = data?.totals;
  const statusSeries = [
    { key: "completed", label: m.analytics.completed, color: "var(--chart-good)" },
    { key: "cancelled", label: m.analytics.cancelled, color: "var(--chart-serious)" },
    { key: "no_show", label: m.analytics.noShow, color: "var(--chart-critical)" },
  ];

  return (
    <>
      <PageHeader
        title={m.analytics.title}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-a-line bg-a-panel p-0.5">
              {(["d7", "d30", "d90", "m12", "custom"] as Preset[]).map((p) => (
                <button key={p} type="button" onClick={() => setPreset(p)} className={cn("rounded-md px-3 py-1.5 text-[0.8rem] font-medium", preset === p ? "bg-a-accent text-a-on-accent" : "text-a-muted hover:text-a-text")}>
                  {m.analytics[p]}
                </button>
              ))}
            </div>
            {preset === "custom" && (
              <div className="flex items-center gap-1.5">
                <Input type="date" value={custom.start} max={custom.end} onChange={(e) => setCustom({ ...custom, start: e.target.value })} className="w-40" aria-label={m.common.from} />
                <span className="text-a-faint">–</span>
                <Input type="date" value={custom.end} min={custom.start} onChange={(e) => setCustom({ ...custom, end: e.target.value })} className="w-40" aria-label={m.common.to} />
              </div>
            )}
          </div>
        }
      />
      {error ? <Card><ErrorState error={error} onRetry={reload} /></Card> : (
        <div className={cn("space-y-5", loading && data && "opacity-70 transition-opacity")}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {!t ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[108px] rounded-xl" />) : (
              <>
                <Kpi label={m.analytics.revenue} value={salon.money(t.revenue)} current={Number(t.revenue)} previous={Number(t.previous_revenue)} />
                <Kpi label={m.analytics.appointments} value={String(t.appointments)} current={t.appointments} previous={t.previous_appointments} />
                <Kpi label={m.analytics.averageTicket} value={salon.money(t.average_ticket)} sub={`${t.payments} ${m.analytics.payments.toLowerCase()}`} />
                <Kpi label={m.analytics.cancellationRate} value={`${t.cancellation_rate}%`} sub={`${m.analytics.noShowRate}: ${t.no_show_rate}%`} />
              </>
            )}
          </div>

          {t && t.completed_without_payment > 0 && (
            <div className="flex items-start gap-3 rounded-xl border border-a-warning/30 bg-a-warning-soft px-4 py-3 text-[0.84rem] text-a-warning">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              {fmt(m.analytics.unpaidCompleted, { n: t.completed_without_payment })}
            </div>
          )}

          <Card>
            <CardHeader title={m.analytics.revenueOverTime} description={<span className="inline-flex items-center gap-1.5"><Info className="size-3.5" />{m.analytics.revenueNote}</span>} />
            {!data ? <Skeleton className="h-[280px]" /> : data.series.every((s) => Number(s.revenue) === 0) ? <EmptyState title={m.analytics.noData} /> : (
              <TrendArea
                data={data.series.map((s) => ({ period: s.period, revenue: Number(s.revenue) }))}
                x="period"
                y="revenue"
                label={m.analytics.revenue}
                formatX={fmtPeriod}
                formatY={(v) => salon.money(v)}
                height={280}
              />
            )}
          </Card>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Card>
              <CardHeader title={m.analytics.appointmentsOverTime} />
              {!data ? <Skeleton className="h-[260px]" /> : (
                <StackedOutcomes
                  data={data.series.map((s) => ({ period: s.period, completed: s.completed, cancelled: s.cancelled, no_show: s.no_show }))}
                  x="period"
                  series={statusSeries}
                  formatX={fmtPeriod}
                  label={m.analytics.appointmentsOverTime}
                />
              )}
            </Card>
            <Card>
              <CardHeader title={m.analytics.customers} />
              {!t ? <Skeleton className="h-[160px]" /> : (
                <>
                  <SegmentedBar
                    label={m.analytics.customers}
                    parts={[
                      { label: m.analytics.newCustomers, value: t.new_customers, color: "var(--chart-1)" },
                      { label: m.analytics.returningCustomers, value: t.returning_customers, color: "var(--chart-2)" },
                    ]}
                  />
                  <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-a-line pt-5">
                    <div>
                      <dt className="text-[0.78rem] text-a-muted">{m.analytics.retention}</dt>
                      <dd className="mt-1 text-[1.5rem] font-semibold">{t.retention_rate === null ? "—" : `${t.retention_rate}%`}</dd>
                      <dd className="mt-1 text-[0.72rem] leading-snug text-a-faint">{m.analytics.retentionHint}</dd>
                    </div>
                    <div>
                      <dt className="text-[0.78rem] text-a-muted">{m.analytics.refunds}</dt>
                      <dd className="mt-1 text-[1.5rem] font-semibold">{salon.money(t.refunds)}</dd>
                    </div>
                  </dl>
                </>
              )}
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <Card>
              <CardHeader title={m.analytics.revenueByService} />
              <RankedBars items={(data?.revenue_by_service ?? []).map((r) => ({ id: r.id, label: r.name ? tr(r.name) : m.analytics.other, value: Number(r.revenue), sub: `· ${r.count}` }))} format={(v) => salon.money(v)} empty={m.analytics.noData} />
            </Card>
            <Card>
              <CardHeader title={m.analytics.revenueBySpecialist} />
              <RankedBars items={(data?.revenue_by_specialist ?? []).map((r) => ({ id: r.id, label: r.name ? tr(r.name) : m.analytics.other, value: Number(r.revenue), marker: r.color ?? undefined, sub: `· ${r.count}` }))} format={(v) => salon.money(v)} empty={m.analytics.noData} />
            </Card>
            <Card>
              <CardHeader title={m.analytics.popularServices} />
              <RankedBars items={(data?.popular_services ?? []).map((r) => ({ id: r.id, label: tr(r.name), value: r.count }))} format={(v) => String(v)} empty={m.analytics.noData} />
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
