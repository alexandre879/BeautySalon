"use client";

import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from "react";

import { useAdminI18n } from "@/i18n/client";
import { ApiError, fieldErrors } from "@/lib/admin-api";
import { cn } from "@/lib/cn";
import type { Asset, Translated } from "@/lib/types";

import { ImageField } from "./MediaPicker";
import { Button, Checkbox, errorMessage, Field, Input, Modal, Select, Switch, Textarea, TranslatedInput, useFeedback } from "./ui";

type Base = { name: string; label?: ReactNode; hint?: ReactNode; required?: boolean; optional?: boolean; span?: 1 | 2; hidden?: (v: Values) => boolean };
export type FieldDef =
  | (Base & { type: "text" | "email" | "url" | "tel" | "password"; placeholder?: string; maxLength?: number; autoComplete?: string })
  | (Base & { type: "number" | "money"; min?: number; max?: number; step?: number; placeholder?: string })
  | (Base & { type: "textarea"; rows?: number; placeholder?: string })
  | (Base & { type: "translated"; multiline?: boolean; rows?: number; maxLength?: number })
  | (Base & { type: "select"; options: { value: string | number; label: ReactNode }[]; allowEmpty?: ReactNode; numeric?: boolean })
  | (Base & { type: "switch" })
  | (Base & { type: "image"; aspect?: string })
  | (Base & { type: "color" })
  | (Base & { type: "date" | "time" | "datetime" })
  | (Base & { type: "checkboxes"; options: { value: string | number; label: ReactNode }[] })
  | (Base & { type: "heading" })
  | (Base & { type: "custom"; render: (value: unknown, set: (v: unknown) => void, values: Values, errors: Record<string, string>) => ReactNode });

export type Values = Record<string, unknown>;

function toLocalInput(iso: unknown): string {
  if (!iso || typeof iso !== "string") return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function serialize(fields: FieldDef[], values: Values): Values {
  const out: Values = {};
  for (const f of fields) {
    if (f.type === "heading") continue;
    if (f.hidden?.(values)) continue;
    const v = values[f.name];
    switch (f.type) {
      case "image":
        out[f.name] = (v as Asset | null)?.id ?? null;
        break;
      case "number":
      case "money":
        out[f.name] = v === "" || v === null || v === undefined ? null : f.type === "money" ? String(v) : Number(v);
        break;
      case "select":
        out[f.name] = v === "" || v === undefined ? null : f.numeric ? Number(v) : v;
        break;
      case "datetime":
        out[f.name] = v ? new Date(String(v)).toISOString() : null;
        break;
      case "date":
      case "time":
        out[f.name] = v ? v : null;
        break;
      default:
        out[f.name] = v;
    }
  }
  return out;
}

export function initialValues(fields: FieldDef[], source: Values | null | undefined, defaults: Values = {}): Values {
  const out: Values = {};
  for (const f of fields) {
    if (f.type === "heading") continue;
    let v = source?.[f.name] ?? defaults[f.name];
    if (f.type === "datetime") v = toLocalInput(v);
    if (v === undefined || v === null) {
      v = f.type === "switch" ? false : f.type === "translated" ? {} : f.type === "checkboxes" ? [] : f.type === "image" ? null : "";
    }
    out[f.name] = v;
  }
  return out;
}

export function SchemaFields({
  fields, values, setValue, errors, columns = 2,
}: {
  fields: FieldDef[];
  values: Values;
  setValue: (name: string, v: unknown) => void;
  errors: Record<string, string>;
  columns?: 1 | 2;
}) {
  const base = useId();
  return (
    <div className={cn("grid gap-x-5 gap-y-5", columns === 2 && "sm:grid-cols-2")}>
      {fields.map((f) => {
        if (f.hidden?.(values)) return null;
        const id = `${base}-${f.name}`;
        const err = errors[f.name] ?? Object.entries(errors).find(([k]) => k.startsWith(`${f.name}.`))?.[1];
        const span = f.span === 1 && columns === 2 ? "" : "sm:col-span-2";
        const value = values[f.name];
        if (f.type === "heading") {
          return <h3 key={f.name} className="mt-3 border-t border-a-line pt-5 text-[0.82rem] font-semibold uppercase tracking-wide text-a-muted sm:col-span-2 first:mt-0 first:border-0 first:pt-0">{f.label}</h3>;
        }
        if (f.type === "switch") {
          return (
            <div key={f.name} className={span}>
              <Switch id={id} checked={!!value} onChange={(v) => setValue(f.name, v)} label={f.label} hint={f.hint} />
              {err && <p className="mt-1.5 text-[0.78rem] text-a-danger">{err}</p>}
            </div>
          );
        }
        let control: ReactNode;
        switch (f.type) {
          case "text": case "email": case "url": case "tel": case "password":
            control = <Input id={id} type={f.type} value={String(value ?? "")} onChange={(e) => setValue(f.name, e.target.value)} placeholder={f.placeholder} maxLength={f.maxLength} autoComplete={f.autoComplete} invalid={!!err} required={f.required} />;
            break;
          case "number": case "money":
            control = <Input id={id} type="number" inputMode="decimal" value={String(value ?? "")} min={f.min} max={f.max} step={f.step ?? (f.type === "money" ? 0.01 : 1)} placeholder={f.placeholder} onChange={(e) => setValue(f.name, e.target.value)} invalid={!!err} className="tabular" />;
            break;
          case "textarea":
            control = <Textarea id={id} rows={f.rows} value={String(value ?? "")} placeholder={f.placeholder} onChange={(e) => setValue(f.name, e.target.value)} invalid={!!err} />;
            break;
          case "translated":
            control = <TranslatedInput value={value as Translated} onChange={(v) => setValue(f.name, v)} multiline={f.multiline} rows={f.rows} invalid={!!err} maxLength={f.maxLength} />;
            break;
          case "select":
            control = (
              <Select id={id} value={value === null || value === undefined ? "" : String(value)} onChange={(e) => setValue(f.name, e.target.value)} invalid={!!err}>
                {f.allowEmpty !== undefined && <option value="">{f.allowEmpty}</option>}
                {f.options.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label as string}</option>)}
              </Select>
            );
            break;
          case "image":
            control = <ImageField value={value as Asset | null} onChange={(v) => setValue(f.name, v)} aspect={f.aspect} />;
            break;
          case "color":
            control = (
              <div className="flex items-center gap-2">
                <input type="color" aria-label={typeof f.label === "string" ? f.label : f.name} value={String(value || "#000000")} onChange={(e) => setValue(f.name, e.target.value)} className="h-9 w-12 cursor-pointer rounded-lg border border-a-line bg-a-panel p-1" />
                <Input id={id} value={String(value ?? "")} onChange={(e) => setValue(f.name, e.target.value)} className="w-28 font-mono uppercase" maxLength={7} invalid={!!err} />
              </div>
            );
            break;
          case "date":
            control = <Input id={id} type="date" value={String(value ?? "")} onChange={(e) => setValue(f.name, e.target.value)} invalid={!!err} />;
            break;
          case "time":
            control = <Input id={id} type="time" value={String(value ?? "").slice(0, 5)} onChange={(e) => setValue(f.name, e.target.value)} invalid={!!err} />;
            break;
          case "datetime":
            control = <Input id={id} type="datetime-local" value={String(value ?? "")} onChange={(e) => setValue(f.name, e.target.value)} invalid={!!err} />;
            break;
          case "checkboxes": {
            const list = (value as (string | number)[]) ?? [];
            control = (
              <div className="grid max-h-60 gap-2 overflow-y-auto rounded-lg border border-a-line p-3 sm:grid-cols-2">
                {f.options.map((o) => (
                  <Checkbox
                    key={String(o.value)}
                    checked={list.includes(o.value)}
                    onChange={(on) => setValue(f.name, on ? [...list, o.value] : list.filter((x) => x !== o.value))}
                    label={o.label}
                  />
                ))}
              </div>
            );
            break;
          }
          case "custom":
            control = f.render(value, (v) => setValue(f.name, v), values, errors);
            break;
        }
        return (
          <Field key={f.name} label={f.label} hint={f.hint} error={f.type === "custom" ? undefined : err} htmlFor={id} optional={f.optional} className={span}>
            {control}
          </Field>
        );
      })}
    </div>
  );
}

export function useSchemaForm(fields: FieldDef[], source: Values | null | undefined, defaults?: Values) {
  const [values, setValues] = useState<Values>(() => initialValues(fields, source, defaults));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const reset = useCallback((src: Values | null | undefined) => {
    setValues(initialValues(fields, src, defaults));
    setErrors({});
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setValue = useCallback((name: string, v: unknown) => {
    setValues((prev) => ({ ...prev, [name]: v }));
    setErrors((prev) => {
      if (!prev[name]) return prev;
      const { [name]: _drop, ...rest } = prev;
      void _drop;
      return rest;
    });
    setDirty(true);
  }, []);
  return { values, setValue, setValues, errors, setErrors, dirty, setDirty, reset, payload: () => serialize(fields, values) };
}

/** Modal with a schema form: handles submit, server validation errors and toasts. */
export function FormModal<T>({
  open, onClose, title, description, fields, source, defaults, onSubmit, onSaved, submitLabel, size = "lg", extra, transform,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  fields: FieldDef[];
  source?: Values | null;
  defaults?: Values;
  onSubmit: (payload: Values) => Promise<T>;
  onSaved?: (result: T) => void;
  submitLabel?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  extra?: (values: Values, setValue: (n: string, v: unknown) => void) => ReactNode;
  transform?: (payload: Values, values: Values) => Values;
}) {
  const { m } = useAdminI18n();
  const { toast } = useFeedback();
  const form = useSchemaForm(fields, source, defaults);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const formId = useId();
  const sourceKey = useMemo(() => JSON.stringify(source ?? null), [source]);

  useEffect(() => {
    if (open) {
      form.reset(source);
      setFormError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sourceKey]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const payload = transform ? transform(form.payload(), form.values) : form.payload();
      const result = await onSubmit(payload);
      toast(m.common.saved);
      onSaved?.(result);
      onClose();
    } catch (err) {
      const fe = fieldErrors(err);
      form.setErrors(fe);
      const general = fe.detail || fe.non_field_errors || (err instanceof ApiError && !Object.keys(fe).length ? errorMessage(err, m) : Object.keys(fe).length ? m.common.fixErrors : errorMessage(err, m));
      setFormError(general);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size={size}
      footer={
        <>
          <Button onClick={onClose}>{m.common.cancel}</Button>
          <Button variant="primary" type="submit" form={formId} loading={saving}>{submitLabel ?? m.common.save}</Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate>
        {formError && <div role="alert" className="mb-5 rounded-lg border border-a-danger/30 bg-a-danger-soft px-4 py-3 text-[0.85rem] text-a-danger">{formError}</div>}
        <SchemaFields fields={fields} values={form.values} setValue={form.setValue} errors={form.errors} />
        {extra?.(form.values, form.setValue)}
      </form>
    </Modal>
  );
}
