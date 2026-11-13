"use client";

import { ArrowLeft, CalendarOff, Copy, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { use, useEffect, useState } from "react";

import { useAuth } from "@/components/admin/AuthProvider";
import { employeeFields } from "@/components/admin/forms";
import { useResource } from "@/components/admin/hooks";
import { useSalon } from "@/components/admin/SalonContext";
import { SchemaFields, useSchemaForm, type Values } from "@/components/admin/SchemaForm";
import { FormModal } from "@/components/admin/SchemaForm";
import { zonedISO } from "@/components/admin/time";
import {
  Avatar, Button, Card, EmptyState, ErrorState, Input, LoadingRows, Switch, Tabs, errorMessage, useFeedback, useTr,
} from "@/components/admin/ui";
import { useAdminI18n } from "@/i18n/client";
import { WEEKDAYS_LONG } from "@/i18n/format";
import { api, fieldErrors } from "@/lib/admin-api";
import type { AdminEmployee, AdminService } from "@/lib/admin-types";

type Window = { weekday: number; start_time: string; end_time: string; label?: string };
type Schedule = { working_hours: Window[]; breaks: Window[] };
type TimeOff = { id: number; employee: number; starts_at: string; ends_at: string; reason: string };

function ScheduleEditor({ employeeId, canEdit }: { employeeId: number; canEdit: boolean }) {
  const { m, locale } = useAdminI18n();
  const { toast } = useFeedback();
  const { data, reload } = useResource<Schedule>(`admin/employees/${employeeId}/schedule/`);
  const [draft, setDraft] = useState<Schedule | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (data) setDraft(structuredClone(data)); }, [data]);
  if (!draft) return <LoadingRows rows={7} />;

  const byDay = (list: Window[], d: number) => list.map((w, i) => ({ w, i })).filter(({ w }) => w.weekday === d);
  const set = (key: keyof Schedule, i: number, patch: Partial<Window>) =>
    setDraft({ ...draft, [key]: draft[key].map((w, j) => (j === i ? { ...w, ...patch } : w)) });
  const removeAt = (key: keyof Schedule, i: number) => setDraft({ ...draft, [key]: draft[key].filter((_, j) => j !== i) });
  const add = (key: keyof Schedule, d: number, start: string, end: string) => setDraft({ ...draft, [key]: [...draft[key], { weekday: d, start_time: start, end_time: end }] });
  const toggleDay = (d: number, on: boolean) =>
    setDraft(on
      ? { ...draft, working_hours: [...draft.working_hours, { weekday: d, start_time: "10:00", end_time: "19:00" }] }
      : { working_hours: draft.working_hours.filter((w) => w.weekday !== d), breaks: draft.breaks.filter((w) => w.weekday !== d) });
  const copyMonday = () => {
    const days = [...new Set(draft.working_hours.map((w) => w.weekday))].filter((d) => d !== 0);
    const monWh = draft.working_hours.filter((w) => w.weekday === 0);
    const monBr = draft.breaks.filter((w) => w.weekday === 0);
    setDraft({
      working_hours: [...draft.working_hours.filter((w) => !days.includes(w.weekday)), ...days.flatMap((d) => monWh.map((w) => ({ ...w, weekday: d })))],
      breaks: [...draft.breaks.filter((w) => !days.includes(w.weekday)), ...days.flatMap((d) => monBr.map((w) => ({ ...w, weekday: d })))],
    });
  };
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await api(`admin/employees/${employeeId}/schedule/`, { method: "PUT", body: draft });
      toast(m.team.scheduleSaved);
      await reload();
    } catch (err) {
      const fe = fieldErrors(err);
      setError(Object.values(fe)[0] ?? errorMessage(err, m));
    } finally {
      setSaving(false);
    }
  };
  const timeInput = (value: string, onChange: (v: string) => void) => (
    <Input type="time" value={value.slice(0, 5)} onChange={(e) => onChange(e.target.value)} disabled={!canEdit} className="h-8 w-[104px] text-[0.82rem]" />
  );

  return (
    <div>
      {error && <div role="alert" className="mb-4 rounded-lg bg-a-danger-soft px-4 py-3 text-[0.85rem] text-a-danger">{error}</div>}
      <div className="divide-y divide-a-line rounded-xl border border-a-line">
        {WEEKDAYS_LONG[locale].map((name, d) => {
          const wh = byDay(draft.working_hours, d);
          const br = byDay(draft.breaks, d);
          const working = wh.length > 0;
          return (
            <div key={d} className="grid gap-3 px-4 py-3 md:grid-cols-[170px_1fr_1fr]">
              <div className="flex items-center gap-3">
                <Switch checked={working} onChange={(v) => toggleDay(d, v)} disabled={!canEdit} />
                <span className="text-[0.85rem] font-medium capitalize">{name}</span>
              </div>
              {working ? (
                <>
                  <div className="space-y-1.5">
                    <p className="text-[0.7rem] uppercase tracking-wide text-a-faint">{m.team.workingHours}</p>
                    {wh.map(({ w, i }) => (
                      <div key={i} className="flex items-center gap-1.5">
                        {timeInput(w.start_time, (v) => set("working_hours", i, { start_time: v }))}
                        <span className="text-a-faint">–</span>
                        {timeInput(w.end_time, (v) => set("working_hours", i, { end_time: v }))}
                        {canEdit && wh.length > 1 && <Button size="icon" variant="ghost" className="size-7" onClick={() => removeAt("working_hours", i)} aria-label={m.common.remove}><X className="size-3.5" /></Button>}
                      </div>
                    ))}
                    {canEdit && <button type="button" onClick={() => add("working_hours", d, "15:00", "19:00")} className="text-[0.75rem] text-a-accent hover:underline">+ {m.team.addWindow}</button>}
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-[0.7rem] uppercase tracking-wide text-a-faint">{m.team.breaks}</p>
                    {br.map(({ w, i }) => (
                      <div key={i} className="flex items-center gap-1.5">
                        {timeInput(w.start_time, (v) => set("breaks", i, { start_time: v }))}
                        <span className="text-a-faint">–</span>
                        {timeInput(w.end_time, (v) => set("breaks", i, { end_time: v }))}
                        {canEdit && <Button size="icon" variant="ghost" className="size-7" onClick={() => removeAt("breaks", i)} aria-label={m.common.remove}><X className="size-3.5" /></Button>}
                      </div>
                    ))}
                    {canEdit && <button type="button" onClick={() => add("breaks", d, "14:00", "14:30")} className="text-[0.75rem] text-a-accent hover:underline">+ {m.team.addBreak}</button>}
                  </div>
                </>
              ) : (
                <p className="self-center text-[0.82rem] text-a-faint md:col-span-2">{m.team.dayOff}</p>
              )}
            </div>
          );
        })}
      </div>
      {canEdit && (
        <div className="mt-4 flex flex-wrap justify-between gap-2">
          <Button icon={<Copy className="size-4" />} onClick={copyMonday}>{m.team.copyToAll}</Button>
          <Button variant="primary" loading={saving} onClick={save}>{m.common.saveChanges}</Button>
        </div>
      )}
    </div>
  );
}

function TimeOffList({ employeeId, canEdit }: { employeeId: number; canEdit: boolean }) {
  const { m } = useAdminI18n();
  const { toast, confirm } = useFeedback();
  const salon = useSalon();
  const { data, reload } = useResource<TimeOff[]>("admin/time-off/", { employee: employeeId, upcoming: true });
  const [open, setOpen] = useState(false);
  return (
    <div>
      {canEdit && <div className="mb-3 flex justify-end"><Button variant="primary" size="sm" icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>{m.team.timeOffNew}</Button></div>}
      {!data ? <LoadingRows rows={3} /> : !data.length ? <EmptyState icon={<CalendarOff className="size-5" />} title={m.team.timeOffEmpty} /> : (
        <ul className="divide-y divide-a-line rounded-xl border border-a-line">
          {data.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3 text-[0.85rem]">
              <span>
                <span className="font-medium">{salon.dateLabel(t.starts_at)} {salon.time(t.starts_at)} → {salon.dateLabel(t.ends_at)} {salon.time(t.ends_at)}</span>
                {t.reason && <span className="ml-2 text-a-muted">· {t.reason}</span>}
              </span>
              {canEdit && (
                <Button size="icon" variant="ghost" className="size-8 text-a-danger" aria-label={m.common.delete} onClick={async () => {
                  if (!(await confirm({ title: m.common.deleteTitle, danger: true, confirmLabel: m.common.delete }))) return;
                  try { await api(`admin/time-off/${t.id}/`, { method: "DELETE" }); toast(m.common.deleted); void reload(); } catch (err) { toast(errorMessage(err, m), "error"); }
                }}><Trash2 className="size-4" /></Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <FormModal
        open={open}
        onClose={() => setOpen(false)}
        title={m.team.timeOffNew}
        size="md"
        fields={[
          { name: "start_day", type: "date", label: m.team.startsAt, span: 1 },
          { name: "end_day", type: "date", label: m.team.endsAt, span: 1 },
          { name: "all_day", type: "switch", label: m.team.allDay },
          { name: "start_time", type: "time", label: m.common.from, span: 1, hidden: (v) => !!v.all_day },
          { name: "end_time", type: "time", label: m.common.to, span: 1, hidden: (v) => !!v.all_day },
          { name: "reason", type: "text", label: m.team.reason, optional: true },
        ]}
        defaults={{ all_day: true, start_time: "10:00", end_time: "14:00" }}
        transform={(p, v) => {
          const startDay = String(v.start_day || "");
          const endDay = String(v.end_day || v.start_day || "");
          return {
            employee: employeeId,
            reason: p.reason ?? "",
            starts_at: startDay ? zonedISO(startDay, v.all_day ? "00:00" : String(v.start_time), salon.tz) : null,
            ends_at: endDay ? zonedISO(endDay, v.all_day ? "23:59" : String(v.end_time), salon.tz) : null,
          };
        }}
        onSubmit={(payload) => api("admin/time-off/", { method: "POST", body: payload })}
        onSaved={() => void reload()}
      />
    </div>
  );
}

export default function EmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { m, locale } = useAdminI18n();
  const tr = useTr();
  const { can } = useAuth();
  const { toast, confirm } = useFeedback();
  const [tab, setTab] = useState<"profile" | "schedule" | "timeoff">("profile");
  const { data: e, error, mutate, reload } = useResource<AdminEmployee>(`admin/employees/${id}/`);
  const { data: services } = useResource<AdminService[]>(can("services.view") ? "admin/services/" : null);
  const fields = employeeFields(m, (services ?? []).map((s) => ({ value: s.id, label: tr(s.name) })));
  const form = useSchemaForm(fields, e as unknown as Values);
  const [saving, setSaving] = useState(false);
  const canEdit = can("employees.manage");
  useEffect(() => { if (e) form.reset(e as unknown as Values); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [e?.id]);

  if (error) return <Card><ErrorState error={error} onRetry={reload} /></Card>;
  if (!e) return <Card padded={false}><LoadingRows rows={8} /></Card>;

  const save = async () => {
    setSaving(true);
    try {
      const updated = await api<AdminEmployee>(`admin/employees/${e.id}/`, { method: "PATCH", body: form.payload() });
      mutate(updated);
      form.setDirty(false);
      toast(m.team.profileSaved);
    } catch (err) {
      form.setErrors(fieldErrors(err));
      toast(errorMessage(err, m), "error");
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    if (!(await confirm({ title: m.common.deleteTitle, text: m.common.deleteText, danger: true, confirmLabel: m.common.delete }))) return;
    try {
      await api(`admin/employees/${e.id}/`, { method: "DELETE" });
      toast(m.common.deleted);
      window.location.href = `/${locale}/admin/team`;
    } catch (err) {
      toast(errorMessage(err, m), "error");
    }
  };

  return (
    <>
      <Link href={`/${locale}/admin/team`} className="mb-4 inline-flex items-center gap-1.5 text-[0.82rem] text-a-muted hover:text-a-text"><ArrowLeft className="size-4" />{m.team.title}</Link>
      <div className="mb-6 flex items-center gap-4">
        <Avatar name={tr(e.name)} src={e.photo?.sm} color={e.color} size={60} />
        <div>
          <h1 className="text-[1.4rem] font-semibold">{tr(e.name)}</h1>
          <p className="text-a-muted">{tr(e.title)}</p>
        </div>
      </div>
      <Tabs value={tab} onChange={setTab} items={[{ value: "profile", label: m.team.profile }, { value: "schedule", label: m.team.schedule }, { value: "timeoff", label: m.team.timeOff }]} />
      <Card>
        {tab === "profile" && (
          <>
            <fieldset disabled={!canEdit}>
              <SchemaFields fields={fields} values={form.values} setValue={form.setValue} errors={form.errors} />
            </fieldset>
            {canEdit && (
              <div className="mt-6 flex justify-between border-t border-a-line pt-4">
                <Button variant="ghost" className="text-a-danger" icon={<Trash2 className="size-4" />} onClick={remove}>{m.common.delete}</Button>
                <Button variant="primary" loading={saving} disabled={!form.dirty} onClick={save}>{m.common.saveChanges}</Button>
              </div>
            )}
          </>
        )}
        {tab === "schedule" && <ScheduleEditor employeeId={e.id} canEdit={can("schedule.manage")} />}
        {tab === "timeoff" && <TimeOffList employeeId={e.id} canEdit={can("schedule.manage")} />}
      </Card>
    </>
  );
}
