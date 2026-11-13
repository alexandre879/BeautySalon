"use client";

import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";

import { useAdminI18n } from "@/i18n/client";
import { api } from "@/lib/admin-api";
import { cn } from "@/lib/cn";

import { invalidate, useResource } from "./hooks";
import { FormModal, type FieldDef, type Values } from "./SchemaForm";
import { Button, Card, CardHeader, EmptyState, ErrorState, LoadingRows, errorMessage, useFeedback } from "./ui";

type Item = { id: number | string; order?: number } & Record<string, unknown>;

/** List + create/edit modal + reorder + delete for a simple admin resource. */
export function CrudList<T extends Item>({
  path, title, description, fields, defaults, renderRow, newLabel, editLabel, empty, sortable, query, transform, filter, toSource, icon, headerExtra,
}: {
  path: string;
  title?: ReactNode;
  description?: ReactNode;
  fields: FieldDef[];
  defaults?: Values;
  renderRow: (item: T) => ReactNode;
  newLabel: string;
  editLabel: string;
  empty: string;
  sortable?: boolean;
  query?: Record<string, string | number | boolean | undefined>;
  transform?: (payload: Values, values: Values) => Values;
  filter?: (item: T) => boolean;
  toSource?: (item: T) => Values;
  icon?: ReactNode;
  headerExtra?: ReactNode;
}) {
  const { m } = useAdminI18n();
  const { toast, confirm } = useFeedback();
  const { data, error, reload } = useResource<T[] | { results: T[] }>(`admin/${path}/`, query);
  const [editing, setEditing] = useState<T | "new" | null>(null);
  const items = (Array.isArray(data) ? data : data?.results ?? []).filter(filter ?? (() => true));

  const move = async (i: number, dir: -1 | 1) => {
    const ids = items.map((x) => x.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    try {
      await api(`admin/${path}/reorder/`, { method: "POST", body: { ids } });
      await reload();
    } catch (err) {
      toast(errorMessage(err, m), "error");
    }
  };
  const remove = async (item: T) => {
    if (!(await confirm({ title: m.common.deleteTitle, text: m.common.deleteText, danger: true, confirmLabel: m.common.delete }))) return;
    try {
      await api(`admin/${path}/${item.id}/`, { method: "DELETE" });
      toast(m.common.deleted);
      invalidate(`admin/${path}`);
      await reload();
    } catch (err) {
      toast(errorMessage(err, m), "error");
    }
  };

  return (
    <Card padded={false}>
      {(title || description) && (
        <div className="px-5 pt-5">
          <CardHeader
            title={title}
            description={description}
            action={<div className="flex gap-2">{headerExtra}<Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setEditing("new")}>{newLabel}</Button></div>}
          />
        </div>
      )}
      {error ? <ErrorState error={error} onRetry={reload} /> : !data ? <LoadingRows rows={3} /> : !items.length ? (
        <EmptyState icon={icon} title={empty} action={!title && <Button variant="primary" onClick={() => setEditing("new")}>{newLabel}</Button>} />
      ) : (
        <ul className={cn("divide-y divide-a-line", !!title && "border-t border-a-line")}>
          {items.map((item, i) => (
            <li key={item.id} className="flex items-center gap-3 px-5 py-3">
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing(item)}>{renderRow(item)}</button>
              {sortable && (
                <>
                  <Button size="icon" variant="ghost" className="size-8" disabled={i === 0} aria-label={m.common.moveUp} onClick={() => move(i, -1)}><ArrowUp className="size-4" /></Button>
                  <Button size="icon" variant="ghost" className="size-8" disabled={i === items.length - 1} aria-label={m.common.moveDown} onClick={() => move(i, 1)}><ArrowDown className="size-4" /></Button>
                </>
              )}
              <Button size="icon" variant="ghost" className="size-8" aria-label={m.common.edit} onClick={() => setEditing(item)}><Pencil className="size-4" /></Button>
              <Button size="icon" variant="ghost" className="size-8 text-a-danger" aria-label={m.common.delete} onClick={() => remove(item)}><Trash2 className="size-4" /></Button>
            </li>
          ))}
        </ul>
      )}
      <FormModal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing === "new" ? newLabel : editLabel}
        fields={fields}
        source={editing && editing !== "new" ? (toSource ? toSource(editing) : (editing as unknown as Values)) : null}
        defaults={defaults}
        transform={transform}
        onSubmit={(payload) =>
          editing && editing !== "new"
            ? api(`admin/${path}/${editing.id}/`, { method: "PATCH", body: payload })
            : api(`admin/${path}/`, { method: "POST", body: { ...payload, order: items.length } })
        }
        onSaved={() => { invalidate(`admin/${path}`); void reload(); }}
      />
    </Card>
  );
}
