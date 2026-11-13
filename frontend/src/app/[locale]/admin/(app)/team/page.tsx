"use client";

import { KeyRound, Plus, UserRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useAuth } from "@/components/admin/AuthProvider";
import { employeeFields } from "@/components/admin/forms";
import { useResource } from "@/components/admin/hooks";
import { FormModal } from "@/components/admin/SchemaForm";
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, LoadingRows, PageHeader, useTr } from "@/components/admin/ui";
import { useAdminI18n } from "@/i18n/client";
import { api } from "@/lib/admin-api";
import type { AdminEmployee, AdminService } from "@/lib/admin-types";
import { cn } from "@/lib/cn";

export default function TeamPage() {
  const { m, locale, fmt } = useAdminI18n();
  const tr = useTr();
  const { can } = useAuth();
  const { data, error, reload } = useResource<AdminEmployee[]>("admin/employees/");
  const { data: services } = useResource<AdminService[]>("admin/services/");
  const [creating, setCreating] = useState(false);

  return (
    <>
      <PageHeader title={m.team.title} actions={can("employees.manage") && <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>{m.team.new}</Button>} />
      {error ? <Card><ErrorState error={error} onRetry={reload} /></Card> : !data ? <Card padded={false}><LoadingRows /></Card> : !data.length ? (
        <Card><EmptyState icon={<UserRound className="size-5" />} title={m.team.empty} /></Card>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((e) => (
            <li key={e.id}>
              <Link href={`/${locale}/admin/team/${e.id}`} className={cn("block rounded-xl border border-a-line bg-a-panel p-4 transition hover:border-a-line-strong hover:shadow-sm", !e.is_active && "opacity-60")}>
                <div className="flex items-center gap-3.5">
                  <Avatar name={tr(e.name)} src={e.photo?.sm} color={e.color} size={52} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{tr(e.name)}</p>
                    <p className="truncate text-[0.8rem] text-a-muted">{tr(e.title)}</p>
                  </div>
                  <span className="size-3 rounded-full ring-2 ring-a-panel" style={{ background: e.color }} aria-hidden />
                </div>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {!e.is_active && <Badge>{m.common.inactive}</Badge>}
                  {e.is_active && !e.is_bookable_online && <Badge tone="warning">{m.services.hiddenOnline}</Badge>}
                  <Badge tone="info">{fmt(m.team.upcoming, { n: e.upcoming_appointments ?? 0 })}</Badge>
                  <Badge>{e.services.length} {m.team.services.toLowerCase()}</Badge>
                  {e.has_account && <Badge tone="accent"><KeyRound className="size-3" />{m.team.hasAccount}</Badge>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <FormModal
        open={creating}
        onClose={() => setCreating(false)}
        title={m.team.new}
        size="xl"
        fields={employeeFields(m, (services ?? []).map((s) => ({ value: s.id, label: tr(s.name) })))}
        defaults={{ color: "#A8845B", is_active: true, is_bookable_online: true, show_on_website: true, services: [] }}
        onSubmit={(payload) => api("admin/employees/", { method: "POST", body: payload })}
        onSaved={() => void reload()}
      />
    </>
  );
}
