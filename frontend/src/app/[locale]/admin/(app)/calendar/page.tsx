"use client";

import { CalendarPlus, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { AppointmentDrawer, NewAppointmentModal } from "@/components/admin/appointments";
import { useAuth } from "@/components/admin/AuthProvider";
import { useResource } from "@/components/admin/hooks";
import { useSalon } from "@/components/admin/SalonContext";
import { addDays, startOfWeek, todayIn, weekdayIndex, zonedDay, zonedISO, zonedMinutes } from "@/components/admin/time";
import { Avatar, Button, Card, EmptyState, Select, Switch, useTr } from "@/components/admin/ui";
import { useAdminI18n } from "@/i18n/client";
import { longDate, MONTHS, WEEKDAYS_SHORT } from "@/i18n/format";
import type { AdminAppointment, AdminEmployee } from "@/lib/admin-types";
import { cn } from "@/lib/cn";

type View = "day" | "week" | "month";
type Hours = { weekday: number; opens_at: string | null; closes_at: string | null; is_closed: boolean };

const PX_PER_MIN = 1.2; // 72px per hour
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const fmtHour = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:00`;

function blockStyle(a: AdminAppointment, color: string) {
  const base = `color-mix(in oklab, ${color} 16%, var(--a-panel))`;
  if (a.status === "cancelled") return { background: "var(--a-hover)", borderColor: "var(--a-line-strong)", opacity: 0.7 };
  if (a.status === "no_show") return { background: "var(--a-danger-soft)", borderColor: "var(--a-danger)" };
  return { background: base, borderColor: color };
}

/** Assign side-by-side lanes to overlapping appointments within one column. */
function layoutLanes(items: AdminAppointment[], tz: string) {
  const sorted = [...items].sort((a, b) => a.start_at.localeCompare(b.start_at));
  const placed: { a: AdminAppointment; lane: number; lanes: number; start: number; end: number }[] = [];
  let cluster: typeof placed = [];
  let clusterEnd = -1;
  const flush = () => {
    const lanes = Math.max(1, ...cluster.map((c) => c.lane + 1));
    cluster.forEach((c) => (c.lanes = lanes));
    cluster = [];
  };
  for (const a of sorted) {
    const start = zonedMinutes(a.start_at, tz);
    const end = start + Math.max(15, Math.round((new Date(a.end_at).getTime() - new Date(a.start_at).getTime()) / 60000));
    if (start >= clusterEnd) flush();
    const used = new Set(cluster.filter((c) => c.end > start).map((c) => c.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    const item = { a, lane, lanes: 1, start, end };
    cluster.push(item);
    placed.push(item);
    clusterEnd = Math.max(clusterEnd, end);
  }
  flush();
  return placed;
}

export default function CalendarPage() {
  const { m, locale, fmt } = useAdminI18n();
  const tr = useTr();
  const { can } = useAuth();
  const salon = useSalon();
  const tz = salon.tz;
  const [view, setView] = useState<View>("day");
  const [day, setDay] = useState<string>(() => todayIn(tz));
  const [employeeFilter, setEmployeeFilter] = useState<string>("");
  const [showCancelled, setShowCancelled] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [preset, setPreset] = useState<{ employee?: number; day?: string; time?: string } | null>(null);
  const [now, setNow] = useState(() => new Date());
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => setDay(todayIn(tz)), [tz]);

  const range = useMemo(() => {
    if (view === "day") return { from: day, to: addDays(day, 1) };
    if (view === "week") {
      const s = startOfWeek(day);
      return { from: s, to: addDays(s, 7) };
    }
    const first = `${day.slice(0, 7)}-01`;
    const gridStart = startOfWeek(first);
    return { from: gridStart, to: addDays(gridStart, 42) };
  }, [view, day]);

  const { data: employees } = useResource<AdminEmployee[]>("admin/employees/");
  const { data: hours } = useResource<Hours[]>("admin/business-hours/");
  const { data: appts, loading, reload } = useResource<AdminAppointment[]>("admin/appointments/", {
    all: true,
    start: zonedISO(range.from, "00:00", tz),
    end: zonedISO(range.to, "00:00", tz),
    employee: employeeFilter || undefined,
  });

  const active = (employees ?? []).filter((e) => e.is_active && (!employeeFilter || String(e.id) === employeeFilter));
  const list = (appts ?? []).filter((a) => showCancelled || a.status !== "cancelled");
  const empColor = (id: number) => employees?.find((e) => e.id === id)?.color ?? "var(--a-accent)";

  const [startMin, endMin] = useMemo(() => {
    const open = (hours ?? []).filter((h) => !h.is_closed && h.opens_at && h.closes_at);
    let s = open.length ? Math.min(...open.map((h) => toMin(h.opens_at!))) : 9 * 60;
    let e = open.length ? Math.max(...open.map((h) => toMin(h.closes_at!))) : 21 * 60;
    for (const a of list) {
      s = Math.min(s, zonedMinutes(a.start_at, tz));
      e = Math.max(e, zonedMinutes(a.end_at, tz) || 24 * 60);
    }
    return [Math.floor(s / 60) * 60, Math.min(24 * 60, Math.ceil(e / 60) * 60)];
  }, [hours, list, tz]);

  useEffect(() => {
    if (view === "month" || !scrollRef.current) return;
    const nowMin = zonedMinutes(now, tz);
    const target = day === todayIn(tz) ? Math.max(0, (nowMin - startMin - 60) * PX_PER_MIN) : 0;
    scrollRef.current.scrollTop = target;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, day, startMin]);

  const step = (dir: number) => {
    if (view === "day") setDay(addDays(day, dir));
    else if (view === "week") setDay(addDays(day, dir * 7));
    else {
      const [y, mo] = day.split("-").map(Number);
      const d = new Date(Date.UTC(y, mo - 1 + dir, 1));
      setDay(d.toISOString().slice(0, 10));
    }
  };

  const title = view === "day"
    ? longDate(locale, day, true)
    : view === "week"
      ? `${Number(range.from.slice(8))} ${MONTHS[locale][Number(range.from.slice(5, 7)) - 1]} – ${Number(addDays(range.to, -1).slice(8))} ${MONTHS[locale][Number(addDays(range.to, -1).slice(5, 7)) - 1]} ${range.from.slice(0, 4)}`
      : `${MONTHS[locale][Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;

  const canCreate = can("appointments.manage");
  const hoursRows = Array.from({ length: (endMin - startMin) / 60 }, (_, i) => startMin + i * 60);
  const gridHeight = (endMin - startMin) * PX_PER_MIN;
  const today = todayIn(tz);
  const nowMin = zonedMinutes(now, tz);

  const onGridClick = (e: React.MouseEvent<HTMLDivElement>, colDay: string, employee?: number) => {
    if (!canCreate || e.target !== e.currentTarget) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const min = startMin + Math.floor((e.clientY - rect.top) / PX_PER_MIN / 15) * 15;
    const time = `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
    setPreset({ employee, day: colDay, time });
  };

  const Block = ({ a, lane = 0, lanes = 1, compact = false }: { a: AdminAppointment; lane?: number; lanes?: number; compact?: boolean }) => {
    const top = (zonedMinutes(a.start_at, tz) - startMin) * PX_PER_MIN;
    const dur = Math.max(15, Math.round((new Date(a.end_at).getTime() - new Date(a.start_at).getTime()) / 60000));
    const height = Math.max(22, dur * PX_PER_MIN - 2);
    const color = a.employee.color || empColor(a.employee.id);
    return (
      <button
        type="button"
        onClick={() => setOpenId(a.id)}
        className={cn(
          "absolute overflow-hidden rounded-md border-l-[3px] px-2 py-1 text-left text-[0.72rem] leading-tight shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition hover:z-10 hover:shadow-md",
          a.status === "pending" && "border-dashed",
          a.status === "cancelled" && "line-through",
        )}
        style={{ top, height, left: `calc(${(lane / lanes) * 100}% + 2px)`, width: `calc(${100 / lanes}% - 4px)`, ...blockStyle(a, color) }}
        title={`${salon.time(a.start_at)}–${salon.time(a.end_at)} · ${a.customer.full_name} · ${tr(a.service.name)}`}
      >
        <span className="block font-semibold tabular text-a-text">{salon.time(a.start_at)}{!compact && height > 36 && <span className="font-normal text-a-muted"> – {salon.time(a.end_at)}</span>}</span>
        {height > 30 && <span className="block truncate font-medium text-a-text">{a.customer.full_name}</span>}
        {height > 48 && <span className="block truncate text-a-muted">{tr(a.service.name)}</span>}
        {a.status === "pending" && height > 64 && <span className="mt-0.5 inline-block rounded bg-a-warning-soft px-1 text-[0.65rem] text-a-warning">{m.status.pending}</span>}
      </button>
    );
  };

  const TimeGutter = () => (
    <div className="relative w-14 shrink-0 border-r border-a-line" style={{ height: gridHeight }}>
      {hoursRows.map((h) => (
        <span key={h} className="absolute right-2 -translate-y-1/2 text-[0.68rem] tabular text-a-faint" style={{ top: (h - startMin) * PX_PER_MIN }}>
          {h === startMin ? "" : fmtHour(h)}
        </span>
      ))}
    </div>
  );

  const GridLines = () => (
    <>
      {hoursRows.map((h) => (
        <div key={h} className="pointer-events-none absolute inset-x-0 border-t border-a-line" style={{ top: (h - startMin) * PX_PER_MIN }} />
      ))}
      {hoursRows.map((h) => (
        <div key={`h${h}`} className="pointer-events-none absolute inset-x-0 border-t border-dashed border-a-line/60" style={{ top: (h - startMin + 30) * PX_PER_MIN }} />
      ))}
    </>
  );

  const NowLine = ({ show }: { show: boolean }) =>
    show && nowMin >= startMin && nowMin <= endMin ? (
      <div className="pointer-events-none absolute inset-x-0 z-20 flex items-center" style={{ top: (nowMin - startMin) * PX_PER_MIN }}>
        <span className="-ml-1 size-2 rounded-full bg-a-danger" />
        <span className="h-px flex-1 bg-a-danger" />
      </div>
    ) : null;

  const isClosed = (d: string) => (hours ?? []).find((h) => h.weekday === weekdayIndex(d))?.is_closed;

  return (
    <>
      <div className="mb-5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-2 text-[1.45rem] font-semibold tracking-tight">{m.calendar.title}</h1>
          <Button size="sm" onClick={() => setDay(todayIn(tz))}>{m.calendar.today}</Button>
          <Button size="icon" variant="ghost" className="size-8" onClick={() => step(-1)} aria-label={m.calendar.previous}><ChevronLeft className="size-4" /></Button>
          <Button size="icon" variant="ghost" className="size-8" onClick={() => step(1)} aria-label={m.calendar.next}><ChevronRight className="size-4" /></Button>
          <span className="text-[0.95rem] font-medium">{title}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-a-line bg-a-panel p-0.5">
            {(["day", "week", "month"] as View[]).map((v) => (
              <button key={v} type="button" onClick={() => setView(v)} className={cn("rounded-md px-3 py-1.5 text-[0.8rem] font-medium transition-colors", view === v ? "bg-a-accent text-a-on-accent" : "text-a-muted hover:text-a-text")}>
                {m.calendar[v]}
              </button>
            ))}
          </div>
          {(employees?.length ?? 0) > 1 && (
            <div className="w-56">
              <Select value={employeeFilter} onChange={(e) => setEmployeeFilter(e.target.value)} aria-label={m.calendar.allSpecialists}>
                <option value="">{m.calendar.allSpecialists}</option>
                {(employees ?? []).filter((e) => e.is_active).map((e) => <option key={e.id} value={e.id}>{tr(e.name)}</option>)}
              </Select>
            </div>
          )}
          <Switch checked={showCancelled} onChange={setShowCancelled} label={<span className="text-[0.8rem] text-a-muted">{m.status.cancelled}</span>} />
          {canCreate && <Button variant="primary" icon={<CalendarPlus className="size-4" />} onClick={() => setPreset({ day })}>{m.calendar.newAppointment}</Button>}
        </div>
      </div>

      {employees && employees.length === 0 ? (
        <Card><EmptyState title={m.calendar.noSpecialists} /></Card>
      ) : view === "month" ? (
        <Card padded={false} className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-a-line bg-a-raised text-center text-[0.72rem] font-medium text-a-muted">
            {WEEKDAYS_SHORT[locale].map((d) => <div key={d} className="py-2">{d}</div>)}
          </div>
          <div className={cn("grid grid-cols-7", loading && "opacity-60")}>
            {Array.from({ length: 42 }, (_, i) => addDays(range.from, i)).map((d) => {
              const items = list.filter((a) => zonedDay(a.start_at, tz) === d);
              const inMonth = d.slice(0, 7) === day.slice(0, 7);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => { setDay(d); setView("day"); }}
                  className={cn("min-h-[108px] border-b border-r border-a-line p-1.5 text-left align-top transition-colors hover:bg-a-hover [&:nth-child(7n)]:border-r-0", !inMonth && "bg-a-raised/60 text-a-faint", isClosed(d) && "bg-[repeating-linear-gradient(135deg,transparent,transparent_6px,var(--a-hover)_6px,var(--a-hover)_7px)]")}
                >
                  <span className={cn("mb-1 inline-flex size-6 items-center justify-center rounded-full text-[0.75rem] tabular", d === today && "bg-a-accent font-semibold text-a-on-accent")}>{Number(d.slice(8))}</span>
                  <span className="block space-y-0.5">
                    {items.slice(0, 3).map((a) => (
                      <span key={a.id} className="flex items-center gap-1 truncate rounded px-1 text-[0.68rem]" style={{ background: `color-mix(in oklab, ${a.employee.color} 14%, transparent)` }}>
                        <span className="tabular font-medium">{salon.time(a.start_at)}</span>
                        <span className="truncate">{a.customer.full_name}</span>
                      </span>
                    ))}
                    {items.length > 3 && <span className="block px-1 text-[0.68rem] text-a-muted">{fmt(m.calendar.more, { n: items.length - 3 })}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </Card>
      ) : (
        <Card padded={false} className="overflow-hidden">
          {/* Column headers */}
          <div className="flex border-b border-a-line bg-a-raised">
            <div className="w-14 shrink-0 border-r border-a-line" />
            {view === "day"
              ? active.map((e) => (
                  <div key={e.id} className="flex min-w-[150px] flex-1 items-center gap-2 border-r border-a-line px-3 py-2.5 last:border-r-0">
                    <Avatar name={tr(e.name)} color={e.color} src={e.photo?.sm} size={26} />
                    <span className="truncate text-[0.82rem] font-medium">{tr(e.name)}</span>
                  </div>
                ))
              : Array.from({ length: 7 }, (_, i) => addDays(range.from, i)).map((d, i) => (
                  <button key={d} type="button" onClick={() => { setDay(d); setView("day"); }} className="flex min-w-[120px] flex-1 items-center justify-center gap-2 border-r border-a-line py-2.5 text-[0.8rem] last:border-r-0 hover:bg-a-hover">
                    <span className="text-a-muted">{WEEKDAYS_SHORT[locale][i]}</span>
                    <span className={cn("inline-flex size-6 items-center justify-center rounded-full font-semibold tabular", d === today && "bg-a-accent text-a-on-accent")}>{Number(d.slice(8))}</span>
                  </button>
                ))}
          </div>
          <div ref={scrollRef} className="max-h-[calc(100vh-230px)] min-h-[420px] overflow-auto">
            <div className={cn("flex", loading && "opacity-60")}>
              <TimeGutter />
              {view === "day"
                ? active.map((e) => {
                    const items = list.filter((a) => a.employee.id === e.id);
                    return (
                      <div
                        key={e.id}
                        className={cn("relative min-w-[150px] flex-1 border-r border-a-line last:border-r-0", canCreate && "cursor-cell", isClosed(day) && "bg-a-hover/50")}
                        style={{ height: gridHeight }}
                        onClick={(ev) => onGridClick(ev, day, e.id)}
                      >
                        <GridLines />
                        {layoutLanes(items, tz).map((p) => <Block key={p.a.id} a={p.a} lane={p.lane} lanes={p.lanes} />)}
                        <NowLine show={day === today} />
                      </div>
                    );
                  })
                : Array.from({ length: 7 }, (_, i) => addDays(range.from, i)).map((d) => {
                    const items = list.filter((a) => zonedDay(a.start_at, tz) === d);
                    return (
                      <div
                        key={d}
                        className={cn("relative min-w-[120px] flex-1 border-r border-a-line last:border-r-0", canCreate && "cursor-cell", isClosed(d) && "bg-a-hover/50")}
                        style={{ height: gridHeight }}
                        onClick={(ev) => onGridClick(ev, d, employeeFilter ? Number(employeeFilter) : undefined)}
                      >
                        <GridLines />
                        {layoutLanes(items, tz).map((p) => <Block key={p.a.id} a={p.a} lane={p.lane} lanes={p.lanes} compact />)}
                        <NowLine show={d === today} />
                      </div>
                    );
                  })}
            </div>
          </div>
        </Card>
      )}

      <AppointmentDrawer id={openId} onClose={() => setOpenId(null)} onChanged={() => void reload()} />
      <NewAppointmentModal open={!!preset} preset={preset ?? undefined} onClose={() => setPreset(null)} onCreated={() => void reload()} />
    </>
  );
}
