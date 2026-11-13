"use client";

import { ScrollText } from "lucide-react";
import { useState } from "react";

import { useResource } from "@/components/admin/hooks";
import { useSalon } from "@/components/admin/SalonContext";
import { Badge, Button, Card, EmptyState, ErrorState, LoadingRows, PageHeader, Select } from "@/components/admin/ui";
import { useAdminI18n } from "@/i18n/client";
import type { Paginated } from "@/lib/admin-types";

type Row = { id: string; action: keyof ReturnType<typeof useAdminI18n>["m"]["audit"]["actions"]; entity_type: string; entity_id: string; summary: string; ip_address: string | null; actor_email: string | null; actor_name: string | null; created_at: string };
const TONE: Record<string, "success" | "info" | "danger" | "warning" | "neutral" | "accent"> = { create: "success", update: "info", delete: "danger", status: "accent", login: "neutral", login_failed: "warning", security: "warning", other: "neutral" };

export default function AuditPage() {
  const { m, fmt } = useAdminI18n();
  const salon = useSalon();
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useResource<Paginated<Row>>("admin/audit-log/", { action: action || undefined, page, page_size: 40 });
  return (
    <>
      <PageHeader
        title={m.audit.title}
        description={m.audit.intro}
        actions={
          <div className="w-52">
            <Select value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
              <option value="">{m.common.all}</option>
              {Object.entries(m.audit.actions).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </div>
        }
      />
      <Card padded={false}>
        {error ? <ErrorState error={error} onRetry={reload} /> : loading && !data ? <LoadingRows rows={10} /> : !data?.results.length ? <EmptyState icon={<ScrollText className="size-5" />} title={m.audit.empty} /> : (
          <>
            <ul className="divide-y divide-a-line">
              {data.results.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[0.84rem]">
                  <span className="w-40 shrink-0 text-[0.78rem] text-a-muted tabular">{salon.dateLabel(r.created_at)} {salon.time(r.created_at)}</span>
                  <Badge tone={TONE[r.action] ?? "neutral"}>{m.audit.actions[r.action] ?? r.action}</Badge>
                  <span className="min-w-0 flex-1 truncate">{r.summary || `${r.entity_type} ${r.entity_id}`}</span>
                  <span className="text-[0.78rem] text-a-muted">{r.actor_name || r.actor_email || m.audit.system}</span>
                  {r.ip_address && <span className="font-mono text-[0.72rem] text-a-faint">{r.ip_address}</span>}
                </li>
              ))}
            </ul>
            {data.pages > 1 && (
              <div className="flex items-center justify-between border-t border-a-line px-5 py-3 text-[0.8rem] text-a-muted">
                {fmt(m.common.page, { n: data.page, total: data.pages })}
                <div className="flex gap-2">
                  <Button size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>{m.common.previous}</Button>
                  <Button size="sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>{m.common.next}</Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>
    </>
  );
}
