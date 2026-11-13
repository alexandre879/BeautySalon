"use client";

import { Building2, ExternalLink, Globe, LayoutDashboard, Pause, Play, Plus, Search, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useAuth } from "@/components/admin/AuthProvider";
import { useDebounced, useResource } from "@/components/admin/hooks";
import { FormModal, type Values } from "@/components/admin/SchemaForm";
import {
  Badge, Button, Card, CardHeader, Drawer, EmptyState, ErrorState, Input, LoadingRows, PageHeader, Stat, Tabs,
  errorMessage, useFeedback,
} from "@/components/admin/ui";
import { useAdminI18n } from "@/i18n/client";
import { formatMoney } from "@/i18n/format";
import { api, setSelectedTenant } from "@/lib/admin-api";

type Domain = { id: number; domain: string; is_primary: boolean; is_verified: boolean };
type Tenant = {
  id: string; name: string; slug: string; status: "active" | "trial" | "suspended" | "cancelled"; is_demo: boolean;
  plan: number | null; plan_name: string | null; subscription_status: "trialing" | "active" | "past_due" | "cancelled";
  trial_ends_at: string | null; current_period_end: string | null; contact_email: string; internal_notes: string;
  domains: Domain[]; owners: { email: string; name: string }[]; stats: { appointments: number; customers: number; employees: number };
  public_url: string; created_at: string;
};
type Plan = { id: number; code: string; name: string; monthly_price: string; currency: string; max_employees: number | null; max_staff_accounts: number | null; allow_custom_domain: boolean; is_active: boolean; tenants_count?: number };
type Stats = { tenants: { total: number; active: number; trial: number; suspended: number; demo: number; new_30d: number }; appointments_30d: number; estimated_mrr: string; users_total: number };

const STATUS_TONE = { active: "success", trial: "info", suspended: "danger", cancelled: "neutral" } as const;

export default function PlatformPage() {
  const { m, locale } = useAdminI18n();
  const { me } = useAuth();
  const router = useRouter();
  const { toast, confirm } = useFeedback();
  const [tab, setTab] = useState<"salons" | "plans">("salons");
  const [search, setSearch] = useState("");
  const q = useDebounced(search, 300);
  const stats = useResource<Stats>(me.user.is_superadmin ? "platform/stats/" : null);
  const tenants = useResource<{ results: Tenant[]; count: number }>(me.user.is_superadmin ? "platform/tenants/" : null, { search: q || undefined, page_size: 100 });
  const plans = useResource<Plan[]>(me.user.is_superadmin ? "platform/plans/" : null);
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editPlan, setEditPlan] = useState<Plan | "new" | null>(null);
  const [domain, setDomain] = useState("");

  if (!me.user.is_superadmin) return <Card><EmptyState title={m.common.forbidden} /></Card>;
  const open = tenants.data?.results.find((t) => t.id === openId) ?? null;
  const planOptions = (plans.data ?? []).map((p) => ({ value: p.id, label: `${p.name} · ${formatMoney(locale, p.monthly_price, p.currency)}` }));

  const act = async (t: Tenant, path: "suspend" | "activate") => {
    if (path === "suspend" && !(await confirm({ title: m.platform.suspendTitle, text: m.platform.suspendText, danger: true, confirmLabel: m.platform.suspend }))) return;
    try {
      await api(`platform/tenants/${t.id}/${path}/`, { method: "POST" });
      toast(m.common.saved);
      void tenants.reload();
      void stats.reload();
    } catch (err) {
      toast(errorMessage(err, m), "error");
    }
  };
  const addDomain = async (t: Tenant) => {
    try {
      await api(`platform/tenants/${t.id}/domains/`, { method: "POST", body: { domain, is_primary: t.domains.length === 0 } });
      setDomain("");
      void tenants.reload();
    } catch (err) {
      toast(errorMessage(err, m), "error");
    }
  };
  const openDashboard = (t: Tenant) => {
    setSelectedTenant(t.slug);
    router.push(`/${locale}/admin`);
    setTimeout(() => window.location.reload(), 50);
  };

  return (
    <>
      <PageHeader
        title={m.platform.title}
        actions={tab === "salons"
          ? <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>{m.platform.newSalon}</Button>
          : <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditPlan("new")}>{m.platform.newPlan}</Button>}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label={m.platform.activeSalons} value={stats.data?.tenants.active ?? "—"} />
        <Stat label={m.platform.trialSalons} value={stats.data?.tenants.trial ?? "—"} />
        <Stat label={m.platform.suspendedSalons} value={stats.data?.tenants.suspended ?? "—"} />
        <Stat label={m.platform.appointments30} value={stats.data?.appointments_30d ?? "—"} />
        <Stat label={m.platform.mrr} value={stats.data ? formatMoney(locale, stats.data.estimated_mrr, "GEL") : "—"} />
      </div>
      <Tabs value={tab} onChange={setTab} items={[{ value: "salons", label: m.platform.salons, count: tenants.data?.count }, { value: "plans", label: m.platform.plans }]} />
      {tab === "salons" ? (
        <Card padded={false}>
          <div className="border-b border-a-line p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-a-faint" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={m.platform.searchSalons} className="pl-9" />
            </div>
          </div>
          {tenants.error ? <ErrorState error={tenants.error} onRetry={tenants.reload} /> : !tenants.data ? <LoadingRows /> : !tenants.data.results.length ? <EmptyState icon={<Building2 className="size-5" />} title={m.common.noResults} /> : (
            <ul className="divide-y divide-a-line">
              {tenants.data.results.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => setOpenId(t.id)} className="flex w-full flex-wrap items-center gap-3 px-5 py-3 text-left hover:bg-a-hover">
                    <span className="flex size-9 items-center justify-center rounded-lg bg-a-accent-soft font-semibold text-a-accent">{t.name.slice(0, 1)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 font-medium">{t.name}{t.is_demo && <Badge tone="accent">{m.common.demo}</Badge>}</span>
                      <span className="text-[0.78rem] text-a-muted">{t.slug} · {t.owners.map((o) => o.email).join(", ") || "—"}</span>
                    </span>
                    <span className="text-[0.78rem] text-a-muted tabular">{t.stats.employees} · {t.stats.customers} · {t.stats.appointments}</span>
                    <Badge>{t.plan_name ?? m.platform.noPlan}</Badge>
                    <Badge tone={STATUS_TONE[t.status]}>{m.platform.tenantStatuses[t.status]}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : (
        <Card padded={false}>
          {!plans.data ? <LoadingRows /> : (
            <ul className="divide-y divide-a-line">
              {plans.data.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => setEditPlan(p)} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-a-hover">
                    <span className="min-w-0 flex-1">
                      <span className="font-medium">{p.name}</span> <span className="font-mono text-[0.75rem] text-a-faint">{p.code}</span>
                      <span className="block text-[0.78rem] text-a-muted">{m.platform.maxEmployees}: {p.max_employees ?? m.platform.unlimited} · {m.platform.maxAccounts}: {p.max_staff_accounts ?? m.platform.unlimited}</span>
                    </span>
                    <span className="tabular">{formatMoney(locale, p.monthly_price, p.currency)}</span>
                    <Badge>{p.tenants_count ?? 0}</Badge>
                    {!p.is_active && <Badge>{m.common.inactive}</Badge>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Drawer
        open={!!open}
        onClose={() => setOpenId(null)}
        title={open?.name}
        footer={open && (
          <div className="flex w-full flex-wrap gap-2">
            <Button variant="primary" icon={<LayoutDashboard className="size-4" />} onClick={() => openDashboard(open)}>{m.platform.openDashboard}</Button>
            <a href={open.public_url} target="_blank" rel="noopener noreferrer"><Button icon={<ExternalLink className="size-4" />}>{m.nav.viewSite}</Button></a>
            {open.status === "suspended"
              ? <Button icon={<Play className="size-4" />} onClick={() => act(open, "activate")}>{m.platform.activate}</Button>
              : <Button variant="ghost" className="text-a-danger" icon={<Pause className="size-4" />} onClick={() => act(open, "suspend")}>{m.platform.suspend}</Button>}
          </div>
        )}
      >
        {open && (
          <div className="space-y-6 p-5">
            <FormInline tenant={open} planOptions={planOptions} onSaved={() => void tenants.reload()} />
            <div>
              <CardHeader title={m.platform.domains} />
              <ul className="space-y-1.5">
                {open.domains.map((d) => (
                  <li key={d.id} className="flex items-center justify-between rounded-lg border border-a-line px-3 py-2 text-[0.84rem]">
                    <span className="flex items-center gap-2"><Globe className="size-4 text-a-faint" />{d.domain}{d.is_primary && <Badge tone="accent">{m.platform.primary}</Badge>}</span>
                    <Button size="icon" variant="ghost" className="size-7 text-a-danger" aria-label={m.common.remove} onClick={async () => { await api(`platform/tenants/${open.id}/domains/${d.id}/`, { method: "DELETE" }); void tenants.reload(); }}><Trash2 className="size-3.5" /></Button>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex gap-2">
                <Input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="salon.example.com" />
                <Button onClick={() => addDomain(open)} disabled={!domain}>{m.platform.addDomain}</Button>
              </div>
              <p className="mt-2 text-[0.75rem] text-a-faint">{open.public_url}</p>
            </div>
          </div>
        )}
      </Drawer>

      <FormModal
        open={creating}
        onClose={() => setCreating(false)}
        title={m.platform.newSalon}
        fields={[
          { name: "name", type: "text", label: m.common.name, span: 1 },
          { name: "slug", type: "text", label: m.platform.slug, hint: m.platform.slugHint, span: 1, optional: true },
          { name: "owner_name", type: "text", label: m.platform.ownerName, span: 1 },
          { name: "owner_email", type: "email", label: m.platform.ownerEmail, span: 1 },
          { name: "owner_password", type: "password", label: m.platform.ownerPassword, hint: m.auth.passwordHint, autoComplete: "new-password" },
          { name: "plan", type: "select", label: m.platform.plan, allowEmpty: m.platform.noPlan, numeric: true, span: 1, options: planOptions },
          { name: "default_language", type: "select", label: m.settings.defaultLanguage, span: 1, options: (["ka", "en", "ru"] as const).map((l) => ({ value: l, label: m.common.languages[l] })) },
          { name: "currency", type: "text", label: m.settings.currency, span: 1 },
          { name: "timezone", type: "text", label: m.settings.timezone, span: 1 },
          { name: "domain", type: "text", label: m.platform.domain, optional: true, placeholder: "salon.example.com" },
        ]}
        defaults={{ default_language: "ka", currency: "GEL", timezone: "Asia/Tbilisi" }}
        onSubmit={(payload) => api("platform/tenants/", { method: "POST", body: payload })}
        onSaved={() => { void tenants.reload(); void stats.reload(); }}
      />
      <FormModal
        open={!!editPlan}
        onClose={() => setEditPlan(null)}
        title={editPlan === "new" ? m.platform.newPlan : m.platform.plan}
        fields={[
          { name: "name", type: "text", label: m.platform.planName, span: 1 },
          { name: "code", type: "text", label: m.platform.planCode, span: 1 },
          { name: "monthly_price", type: "money", label: m.platform.monthlyPrice, span: 1 },
          { name: "currency", type: "text", label: m.settings.currency, span: 1 },
          { name: "max_employees", type: "number", label: m.platform.maxEmployees, optional: true, span: 1, placeholder: m.platform.unlimited },
          { name: "max_staff_accounts", type: "number", label: m.platform.maxAccounts, optional: true, span: 1, placeholder: m.platform.unlimited },
          { name: "allow_custom_domain", type: "switch", label: m.platform.customDomain, span: 1 },
          { name: "is_active", type: "switch", label: m.common.active, span: 1 },
        ]}
        source={editPlan && editPlan !== "new" ? (editPlan as unknown as Values) : null}
        defaults={{ currency: "GEL", allow_custom_domain: true, is_active: true }}
        onSubmit={(payload) => editPlan && editPlan !== "new" ? api(`platform/plans/${editPlan.id}/`, { method: "PATCH", body: payload }) : api("platform/plans/", { method: "POST", body: payload })}
        onSaved={() => void plans.reload()}
      />
    </>
  );
}

function FormInline({ tenant, planOptions, onSaved }: { tenant: Tenant; planOptions: { value: number; label: string }[]; onSaved: () => void }) {
  const { m } = useAdminI18n();
  const [open, setOpen] = useState(false);
  return (
    <div>
      <dl className="grid grid-cols-2 gap-4 text-[0.84rem]">
        <div><dt className="text-a-faint">{m.common.status}</dt><dd className="mt-0.5"><Badge tone={STATUS_TONE[tenant.status]}>{m.platform.tenantStatuses[tenant.status]}</Badge></dd></div>
        <div><dt className="text-a-faint">{m.platform.subscription}</dt><dd className="mt-0.5">{m.platform.subscriptionStatuses[tenant.subscription_status]}</dd></div>
        <div><dt className="text-a-faint">{m.platform.plan}</dt><dd className="mt-0.5">{tenant.plan_name ?? m.platform.noPlan}</dd></div>
        <div><dt className="text-a-faint">{m.platform.periodEnd}</dt><dd className="mt-0.5">{tenant.current_period_end ?? tenant.trial_ends_at ?? "—"}</dd></div>
        <div className="col-span-2"><dt className="text-a-faint">{m.platform.owner}</dt><dd className="mt-0.5">{tenant.owners.map((o) => `${o.name} <${o.email}>`).join(", ") || "—"}</dd></div>
      </dl>
      <Button size="sm" className="mt-4" onClick={() => setOpen(true)}>{m.common.edit}</Button>
      <FormModal
        open={open}
        onClose={() => setOpen(false)}
        title={tenant.name}
        fields={[
          { name: "name", type: "text", label: m.common.name },
          { name: "status", type: "select", label: m.common.status, span: 1, options: (["active", "trial", "suspended", "cancelled"] as const).map((s) => ({ value: s, label: m.platform.tenantStatuses[s] })) },
          { name: "plan", type: "select", label: m.platform.plan, allowEmpty: m.platform.noPlan, numeric: true, span: 1, options: planOptions },
          { name: "subscription_status", type: "select", label: m.platform.subscription, span: 1, options: (["trialing", "active", "past_due", "cancelled"] as const).map((s) => ({ value: s, label: m.platform.subscriptionStatuses[s] })) },
          { name: "trial_ends_at", type: "date", label: m.platform.trialEnds, optional: true, span: 1 },
          { name: "current_period_end", type: "date", label: m.platform.periodEnd, optional: true, span: 1 },
          { name: "contact_email", type: "email", label: m.platform.contactEmail, optional: true, span: 1 },
          { name: "internal_notes", type: "textarea", label: m.platform.internalNotes, rows: 3 },
        ]}
        source={tenant as unknown as Values}
        onSubmit={(payload) => api(`platform/tenants/${tenant.id}/`, { method: "PATCH", body: payload })}
        onSaved={onSaved}
      />
    </div>
  );
}
