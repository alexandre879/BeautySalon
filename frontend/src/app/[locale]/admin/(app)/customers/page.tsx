"use client";

import { Search, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useAuth } from "@/components/admin/AuthProvider";
import { useDebounced, useResource } from "@/components/admin/hooks";
import { useSalon } from "@/components/admin/SalonContext";
import { customerFields } from "@/components/admin/forms";
import { FormModal } from "@/components/admin/SchemaForm";
import { Avatar, Button, Card, EmptyState, ErrorState, Input, LoadingRows, PageHeader, Select } from "@/components/admin/ui";
import { useAdminI18n } from "@/i18n/client";
import { api } from "@/lib/admin-api";
import type { AdminCustomer, Paginated } from "@/lib/admin-types";

export default function CustomersPage() {
  const { m, locale, fmt } = useAdminI18n();
  const { can } = useAuth();
  const salon = useSalon();
  const [search, setSearch] = useState("");
  const q = useDebounced(search, 300);
  const [ordering, setOrdering] = useState("-last_visit");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const { data, loading, error, reload } = useResource<Paginated<AdminCustomer>>("admin/customers/", { search: q || undefined, ordering, page, page_size: 30 });

  return (
    <>
      <PageHeader
        title={m.customers.title}
        description={data ? `${data.count}` : undefined}
        actions={(can("customers.manage") || can("appointments.manage")) && <Button variant="primary" icon={<UserPlus className="size-4" />} onClick={() => setCreating(true)}>{m.customers.new}</Button>}
      />
      <Card padded={false}>
        <div className="flex flex-col gap-2 border-b border-a-line p-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-a-faint" />
            <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={m.customers.searchPlaceholder} className="pl-9" />
          </div>
          <div className="sm:w-56">
            <Select value={ordering} onChange={(e) => setOrdering(e.target.value)}>
              <option value="-last_visit">{m.customers.sortRecent}</option>
              <option value="full_name">{m.customers.sortName}</option>
              <option value="-total_appointments">{m.customers.sortVisits}</option>
              <option value="-created_at">{m.customers.sortNew}</option>
            </Select>
          </div>
        </div>
        {error ? <ErrorState error={error} onRetry={reload} /> : loading && !data ? <LoadingRows rows={8} /> : !data?.results.length ? (
          <EmptyState icon={<Users className="size-5" />} title={q ? m.common.noResults : m.customers.empty} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-[0.84rem]">
                <thead className="border-b border-a-line text-[0.72rem] uppercase tracking-wide text-a-faint">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">{m.common.name}</th>
                    <th className="px-4 py-2.5 font-medium">{m.common.phone}</th>
                    <th className="px-4 py-2.5 text-right font-medium">{m.customers.visits}</th>
                    <th className="px-4 py-2.5 font-medium">{m.customers.lastVisit}</th>
                    <th className="px-4 py-2.5 font-medium">{m.customers.nextVisit}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-a-line">
                  {data.results.map((c) => (
                    <tr key={c.id} className="transition-colors hover:bg-a-hover">
                      <td className="px-4 py-3">
                        <Link href={`/${locale}/admin/customers/${c.id}`} className="flex items-center gap-2.5">
                          <Avatar name={c.full_name} size={30} />
                          <span>
                            <span className="block font-medium hover:underline">{c.full_name}</span>
                            {c.email && <span className="text-[0.76rem] text-a-muted">{c.email}</span>}
                          </span>
                        </Link>
                      </td>
                      <td className="px-4 py-3 tabular">{c.phone}</td>
                      <td className="px-4 py-3 text-right tabular">{c.completed_appointments ?? 0}<span className="text-a-faint"> / {c.total_appointments ?? 0}</span></td>
                      <td className="px-4 py-3 text-a-muted">{c.last_visit ? salon.dateLabel(c.last_visit) : m.customers.never}</td>
                      <td className="px-4 py-3">{c.next_visit ? <span className="text-a-accent">{salon.dateLabel(c.next_visit)} · {salon.time(c.next_visit)}</span> : <span className="text-a-faint">—</span>}</td>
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
      <FormModal
        open={creating}
        onClose={() => setCreating(false)}
        title={m.customers.new}
        fields={customerFields(m)}
        onSubmit={(payload) => api("admin/customers/", { method: "POST", body: payload })}
        onSaved={() => void reload()}
      />
    </>
  );
}
