"use client";

import { useId, type ReactNode } from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

import { cn } from "@/lib/cn";

/* Chart conventions (see dataviz method): single axis, hairline recessive grid,
   bars <= 24px with 4px rounded data-ends, 2px lines with a 10% wash, crosshair
   tooltips, 2px surface gaps between stacked segments, text in ink tokens. */

const axisTick = { fill: "var(--a-faint)", fontSize: 11 };

function TooltipBox({ title, rows }: { title: ReactNode; rows: { label: ReactNode; value: ReactNode; color?: string }[] }) {
  return (
    <div className="min-w-[150px] rounded-lg border border-a-line bg-a-panel px-3 py-2 text-[0.78rem] shadow-lg">
      <p className="mb-1.5 font-medium text-a-text">{title}</p>
      {rows.map((r, i) => (
        <div key={i} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-a-muted">
            {r.color && <span className="size-2 rounded-full" style={{ background: r.color }} aria-hidden />}
            {r.label}
          </span>
          <span className="font-medium tabular text-a-text">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

/** Single-series trend: 2px line over a 10% wash, crosshair tooltip. */
export function TrendArea({
  data, x, y, formatX, formatY, label, height = 260,
}: {
  data: Record<string, string | number>[];
  x: string;
  y: string;
  formatX: (v: string) => string;
  formatY: (v: number) => string;
  label: string;
  height?: number;
}) {
  const gid = useId().replace(/:/g, "");
  return (
    <div style={{ height }} role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={`g${gid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.16} />
              <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeWidth={1} />
          <XAxis dataKey={x} tickFormatter={(v) => formatX(String(v))} tick={axisTick} axisLine={false} tickLine={false} minTickGap={24} />
          <YAxis tickFormatter={(v) => formatY(Number(v))} tick={axisTick} axisLine={false} tickLine={false} width={64} />
          <Tooltip
            cursor={{ stroke: "var(--a-line-strong)", strokeWidth: 1 }}
            content={(p) =>
              p.active && p.payload?.length ? (
                <TooltipBox title={formatX(String(p.label))} rows={[{ label, value: formatY(Number(p.payload[0].value)), color: "var(--chart-1)" }]} />
              ) : null
            }
          />
          <Area
            type="linear"
            dataKey={y}
            stroke="var(--chart-1)"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill={`url(#g${gid})`}
            activeDot={{ r: 5, fill: "var(--chart-1)", stroke: "var(--a-panel)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Single-series columns (<=24px, 4px rounded top). */
export function Columns({
  data, x, y, formatX, formatY, label, height = 220,
}: {
  data: Record<string, string | number>[];
  x: string;
  y: string;
  formatX: (v: string) => string;
  formatY: (v: number) => string;
  label: string;
  height?: number;
}) {
  return (
    <div style={{ height }} role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap="30%">
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey={x} tickFormatter={(v) => formatX(String(v))} tick={axisTick} axisLine={false} tickLine={false} minTickGap={12} />
          <YAxis tickFormatter={(v) => formatY(Number(v))} tick={axisTick} axisLine={false} tickLine={false} width={60} />
          <Tooltip
            cursor={{ fill: "var(--a-hover)" }}
            content={(p) =>
              p.active && p.payload?.length ? (
                <TooltipBox title={formatX(String(p.label))} rows={[{ label, value: formatY(Number(p.payload[0].value)), color: "var(--chart-1)" }]} />
              ) : null
            }
          />
          <Bar dataKey={y} fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Stacked appointment outcomes per period — status colours with a labelled legend. */
export function StackedOutcomes({
  data, x, series, formatX, label, height = 240,
}: {
  data: Record<string, string | number>[];
  x: string;
  series: { key: string; label: string; color: string }[];
  formatX: (v: string) => string;
  label: string;
  height?: number;
}) {
  return (
    <div>
      <div style={{ height }} role="img" aria-label={label}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap="30%">
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis dataKey={x} tickFormatter={(v) => formatX(String(v))} tick={axisTick} axisLine={false} tickLine={false} minTickGap={12} />
            <YAxis allowDecimals={false} tick={axisTick} axisLine={false} tickLine={false} width={36} />
            <Tooltip
              cursor={{ fill: "var(--a-hover)" }}
              content={(p) =>
                p.active && p.payload?.length ? (
                  <TooltipBox
                    title={formatX(String(p.label))}
                    rows={series.map((s) => ({ label: s.label, value: String(p.payload?.find((e) => e.dataKey === s.key)?.value ?? 0), color: s.color }))}
                  />
                ) : null
              }
            />
            {series.map((s, i) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                stackId="a"
                fill={s.color}
                stroke="var(--a-panel)"
                strokeWidth={2}
                maxBarSize={24}
                radius={i === series.length - 1 ? [4, 4, 0, 0] : 0}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legend items={series.map((s) => ({ label: s.label, color: s.color }))} />
    </div>
  );
}

export function Legend({ items, className }: { items: { label: ReactNode; color: string }[]; className?: string }) {
  return (
    <ul className={cn("mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[0.75rem] text-a-muted", className)}>
      {items.map((it, i) => (
        <li key={i} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: it.color }} aria-hidden />
          {it.label}
        </li>
      ))}
    </ul>
  );
}

/** Ranked horizontal bars in HTML: crisp labels, values in ink, one hue for magnitude. */
export function RankedBars({
  items, format, empty,
}: {
  items: { id: string | number | null; label: string; value: number; marker?: string; sub?: string }[];
  format: (v: number) => string;
  empty: ReactNode;
}) {
  if (!items.length) return <p className="py-8 text-center text-[0.85rem] text-a-faint">{empty}</p>;
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className="space-y-3">
      {items.map((it, i) => (
        <li key={`${it.id}-${i}`} className="group" title={`${it.label}: ${format(it.value)}`}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[0.82rem]">
            <span className="flex min-w-0 items-center gap-2">
              {it.marker && <span className="size-2 shrink-0 rounded-full" style={{ background: it.marker }} aria-hidden />}
              <span className="truncate text-a-text">{it.label}</span>
              {it.sub && <span className="shrink-0 text-a-faint">{it.sub}</span>}
            </span>
            <span className="shrink-0 font-medium tabular text-a-text">{format(it.value)}</span>
          </div>
          <div className="h-2 rounded-full bg-a-hover">
            <div className="h-2 rounded-full bg-[var(--chart-1)] transition-[width] duration-700" style={{ width: `${Math.max(2, (it.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Tall segmented bar: one whole split into parts (e.g. new vs returning customers). */
export function SegmentedBar({ parts, label }: { parts: { label: string; value: number; color: string }[]; label: string }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!total) return null;
  return (
    <div>
      <div className="flex h-7 gap-[2px] overflow-hidden rounded-[4px]" role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${p.value}`).join(", ")}`}>
        {parts.filter((p) => p.value > 0).map((p) => {
          const share = Math.round((p.value / total) * 100);
          return (
            <div key={p.label} className="flex items-center rounded-[4px] px-2 text-[0.72rem] font-semibold text-white" style={{ width: `${(p.value / total) * 100}%`, background: p.color }} title={`${p.label}: ${p.value} (${share}%)`}>
              {share >= 12 && `${share}%`}
            </div>
          );
        })}
      </div>
      <Legend items={parts.map((p) => ({ label: `${p.label} · ${p.value}`, color: p.color }))} />
    </div>
  );
}
