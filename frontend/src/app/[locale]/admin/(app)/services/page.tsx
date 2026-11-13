"use client";

import { ArrowDown, ArrowUp, Eye, EyeOff, ImageOff, Pencil, Plus, Scissors, Star, Tag, Trash2, Users as UsersIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { categoryFields, offerFields, serviceFields } from "@/components/admin/forms";
import { invalidate, useResource } from "@/components/admin/hooks";
import { useSalon } from "@/components/admin/SalonContext";
import { FormModal, type Values } from "@/components/admin/SchemaForm";
import {
  Badge, Button, Card, Checkbox, EmptyState, ErrorState, Input, LoadingRows, PageHeader, Tabs, errorMessage, useFeedback, useTr,
} from "@/components/admin/ui";
import { useAdminI18n } from "@/i18n/client";
import { api } from "@/lib/admin-api";
import type { AdminCategory, AdminEmployee, AdminService } from "@/lib/admin-types";
import type { Asset, Translated } from "@/lib/types";
import { cn } from "@/lib/cn";

type Offer = {
  id: number; title: Translated; description: Translated; badge: Translated; image: Asset | null; discount_type: string;
  discount_value: string; services: number[]; starts_on: string | null; ends_on: string | null; is_active: boolean; order: number;
};
type Link = { employee: number; price_override: string | null; duration_override: number | null };

function Thumb({ asset }: { asset: Asset | null }) {
  return (
    <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-a-hover text-a-faint">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {asset ? <img src={asset.sm} alt="" className="size-full object-cover" /> : <ImageOff className="size-4" />}
    </span>
  );
}

export default function ServicesPage() {
  const { m, plural } = useAdminI18n();
  const tr = useTr();
  const salon = useSalon();
  const { toast, confirm } = useFeedback();
  const [tab, setTab] = useState<"services" | "categories" | "offers">("services");
  const services = useResource<AdminService[]>("admin/services/");
  const categories = useResource<AdminCategory[]>("admin/service-categories/");
  const offers = useResource<Offer[]>("admin/offers/");
  const { data: employees } = useResource<AdminEmployee[]>("admin/employees/");
  const [editService, setEditService] = useState<AdminService | "new" | null>(null);
  const [editCategory, setEditCategory] = useState<AdminCategory | "new" | null>(null);
  const [editOffer, setEditOffer] = useState<Offer | "new" | null>(null);

  const catOptions = (categories.data ?? []).map((c) => ({ value: c.id, label: tr(c.name) }));
  const empOptions = (employees ?? []).map((e) => ({ value: e.id, label: tr(e.name) }));
  const svcOptions = (services.data ?? []).map((s) => ({ value: s.id, label: tr(s.name) }));

  const renderEmployees = (value: unknown, set: (v: unknown) => void) => {
    const links = (value as Link[]) ?? [];
    return (
      <div className="divide-y divide-a-line rounded-lg border border-a-line">
        {(employees ?? []).map((e) => {
          const link = links.find((l) => l.employee === e.id);
          const update = (patch: Partial<Link>) => set(links.map((l) => (l.employee === e.id ? { ...l, ...patch } : l)));
          return (
            <div key={e.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
              <div className="min-w-[160px] flex-1">
                <Checkbox
                  checked={!!link}
                  onChange={(on) => set(on ? [...links, { employee: e.id, price_override: null, duration_override: null }] : links.filter((l) => l.employee !== e.id))}
                  label={<span className="flex items-center gap-2"><span className="size-2 rounded-full" style={{ background: e.color }} />{tr(e.name)}</span>}
                />
              </div>
              {link && (
                <div className="flex gap-2">
                  <Input type="number" min={0} step={0.01} placeholder={m.services.priceOverride} value={link.price_override ?? ""} onChange={(ev) => update({ price_override: ev.target.value || null })} className="h-8 w-36 text-[0.8rem]" aria-label={m.services.priceOverride} />
                  <Input type="number" min={5} step={5} placeholder={m.services.durationOverride} value={link.duration_override ?? ""} onChange={(ev) => update({ duration_override: ev.target.value ? Number(ev.target.value) : null })} className="h-8 w-36 text-[0.8rem]" aria-label={m.services.durationOverride} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const reorder = async (path: string, ids: number[], reload: () => Promise<void>) => {
    try {
      await api(`admin/${path}/reorder/`, { method: "POST", body: { ids } });
      await reload();
      invalidate("admin/");
    } catch (err) {
      toast(errorMessage(err, m), "error");
    }
  };

  const remove = async (path: string, id: number, reload: () => Promise<void>) => {
    if (!(await confirm({ title: m.common.deleteTitle, text: m.common.deleteText, danger: true, confirmLabel: m.common.delete }))) return;
    try {
      await api(`admin/${path}/${id}/`, { method: "DELETE" });
      toast(m.common.deleted);
      await reload();
    } catch (err) {
      toast(errorMessage(err, m), "error");
    }
  };

  const toggle = async (s: AdminService, key: "is_active" | "is_featured") => {
    services.mutate((list) => (list ?? []).map((x) => (x.id === s.id ? { ...x, [key]: !s[key] } : x)));
    try {
      await api(`admin/services/${s.id}/`, { method: "PATCH", body: { [key]: !s[key] } });
    } catch (err) {
      toast(errorMessage(err, m), "error");
      void services.reload();
    }
  };

  const grouped = useMemo(() => {
    const list = services.data ?? [];
    const groups = (categories.data ?? []).map((c) => ({ key: c.id, name: tr(c.name), items: list.filter((s) => s.category === c.id) }));
    const rest = list.filter((s) => !s.category || !(categories.data ?? []).some((c) => c.id === s.category));
    if (rest.length) groups.push({ key: -1, name: m.services.noCategory, items: rest });
    return groups.filter((g) => g.items.length);
  }, [services.data, categories.data, tr, m.services.noCategory]);

  const offerStatus = (o: Offer) => {
    const today = new Date().toISOString().slice(0, 10);
    if (!o.is_active) return <Badge>{m.common.inactive}</Badge>;
    if (o.starts_on && o.starts_on > today) return <Badge tone="info">{m.services.scheduled}</Badge>;
    if (o.ends_on && o.ends_on < today) return <Badge>{m.services.expired}</Badge>;
    return <Badge tone="success">{m.services.running}</Badge>;
  };

  return (
    <>
      <PageHeader
        title={m.services.title}
        actions={
          tab === "services" ? <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditService("new")}>{m.services.new}</Button>
            : tab === "categories" ? <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditCategory("new")}>{m.services.categoryNew}</Button>
              : <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditOffer("new")}>{m.services.offerNew}</Button>
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: "services", label: m.services.tabServices, count: services.data?.length },
          { value: "categories", label: m.services.tabCategories, count: categories.data?.length },
          { value: "offers", label: m.services.tabOffers, count: offers.data?.length },
        ]}
      />

      {tab === "services" && (
        services.error ? <Card><ErrorState error={services.error} onRetry={services.reload} /></Card> :
        !services.data ? <Card padded={false}><LoadingRows /></Card> :
        !services.data.length ? <Card><EmptyState icon={<Scissors className="size-5" />} title={m.services.empty} action={<Button variant="primary" onClick={() => setEditService("new")}>{m.services.new}</Button>} /></Card> : (
          <div className="space-y-5">
            {grouped.map((g) => (
              <Card key={g.key} padded={false}>
                <h2 className="border-b border-a-line px-4 py-3 text-[0.8rem] font-semibold uppercase tracking-wide text-a-muted">{g.name}</h2>
                <ul className="divide-y divide-a-line">
                  {g.items.map((s, i) => (
                    <li key={s.id} className={cn("flex items-center gap-3 px-4 py-3", !s.is_active && "opacity-60")}>
                      <Thumb asset={s.image} />
                      <button type="button" onClick={() => setEditService(s)} className="min-w-0 flex-1 text-left">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-medium hover:underline">{tr(s.name)}</span>
                          {!s.is_active && <Badge>{m.common.inactive}</Badge>}
                          {s.is_active && !s.is_bookable_online && <Badge tone="warning">{m.services.hiddenOnline}</Badge>}
                        </span>
                        <span className="text-[0.78rem] text-a-muted">
                          <span className="inline-flex items-center gap-1">{s.duration_minutes} {m.common.minutesShort} · <UsersIcon className="size-3" aria-label={m.services.specialists} /> {s.employee_links.length}</span>
                        </span>
                      </button>
                      <span className="text-right text-[0.85rem] tabular">
                        {s.promo_price ? <><s className="mr-1.5 text-a-faint">{salon.money(s.price)}</s>{salon.money(s.promo_price)}</> : salon.money(s.price)}
                      </span>
                      <div className="flex items-center">
                        <Button size="icon" variant="ghost" className="size-8" title={m.services.featured} onClick={() => toggle(s, "is_featured")}>
                          <Star className={cn("size-4", s.is_featured && "fill-current text-a-warning")} />
                        </Button>
                        <Button size="icon" variant="ghost" className="size-8" title={m.services.active} onClick={() => toggle(s, "is_active")}>
                          {s.is_active ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                        </Button>
                        <Button size="icon" variant="ghost" className="size-8" disabled={i === 0} aria-label={m.common.moveUp} onClick={() => { const ids = g.items.map((x) => x.id); [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; void reorder("services", ids, services.reload); }}><ArrowUp className="size-4" /></Button>
                        <Button size="icon" variant="ghost" className="size-8" disabled={i === g.items.length - 1} aria-label={m.common.moveDown} onClick={() => { const ids = g.items.map((x) => x.id); [ids[i + 1], ids[i]] = [ids[i], ids[i + 1]]; void reorder("services", ids, services.reload); }}><ArrowDown className="size-4" /></Button>
                        <Button size="icon" variant="ghost" className="size-8" aria-label={m.common.edit} onClick={() => setEditService(s)}><Pencil className="size-4" /></Button>
                        <Button size="icon" variant="ghost" className="size-8 text-a-danger" aria-label={m.common.delete} onClick={() => remove("services", s.id, services.reload)}><Trash2 className="size-4" /></Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        )
      )}

      {tab === "categories" && (
        <Card padded={false}>
          {!categories.data ? <LoadingRows /> : !categories.data.length ? <EmptyState icon={<Tag className="size-5" />} title={m.services.categoriesEmpty} /> : (
            <ul className="divide-y divide-a-line">
              {categories.data.map((c, i, arr) => (
                <li key={c.id} className={cn("flex items-center gap-3 px-4 py-3", !c.is_active && "opacity-60")}>
                  <Thumb asset={c.image} />
                  <button type="button" onClick={() => setEditCategory(c)} className="min-w-0 flex-1 text-left">
                    <span className="block font-medium hover:underline">{tr(c.name)}</span>
                    <span className="text-[0.78rem] text-a-muted">{plural(c.services_count ?? 0, m.services.servicesCount)}</span>
                  </button>
                  <Button size="icon" variant="ghost" className="size-8" disabled={i === 0} aria-label={m.common.moveUp} onClick={() => { const ids = arr.map((x) => x.id); [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; void reorder("service-categories", ids, categories.reload); }}><ArrowUp className="size-4" /></Button>
                  <Button size="icon" variant="ghost" className="size-8" disabled={i === arr.length - 1} aria-label={m.common.moveDown} onClick={() => { const ids = arr.map((x) => x.id); [ids[i + 1], ids[i]] = [ids[i], ids[i + 1]]; void reorder("service-categories", ids, categories.reload); }}><ArrowDown className="size-4" /></Button>
                  <Button size="icon" variant="ghost" className="size-8" aria-label={m.common.edit} onClick={() => setEditCategory(c)}><Pencil className="size-4" /></Button>
                  <Button size="icon" variant="ghost" className="size-8 text-a-danger" aria-label={m.common.delete} onClick={() => remove("service-categories", c.id, categories.reload)}><Trash2 className="size-4" /></Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {tab === "offers" && (
        <Card padded={false}>
          {!offers.data ? <LoadingRows /> : !offers.data.length ? <EmptyState icon={<Tag className="size-5" />} title={m.services.offersEmpty} /> : (
            <ul className="divide-y divide-a-line">
              {offers.data.map((o) => (
                <li key={o.id} className="flex items-center gap-3 px-4 py-3">
                  <Thumb asset={o.image} />
                  <button type="button" onClick={() => setEditOffer(o)} className="min-w-0 flex-1 text-left">
                    <span className="flex items-center gap-2"><span className="font-medium hover:underline">{tr(o.title)}</span>{tr(o.badge) && <Badge tone="accent">{tr(o.badge)}</Badge>}</span>
                    <span className="text-[0.78rem] text-a-muted">
                      {o.discount_type === "percent" ? `${Number(o.discount_value)}%` : o.discount_type === "fixed" ? salon.money(o.discount_value) : m.services.discountTypes.none}
                      {" · "}{o.services.length} {m.services.tabServices.toLowerCase()}
                      {o.ends_on && ` · ${m.services.endsOn}: ${o.ends_on}`}
                    </span>
                  </button>
                  {offerStatus(o)}
                  <Button size="icon" variant="ghost" className="size-8" aria-label={m.common.edit} onClick={() => setEditOffer(o)}><Pencil className="size-4" /></Button>
                  <Button size="icon" variant="ghost" className="size-8 text-a-danger" aria-label={m.common.delete} onClick={() => remove("offers", o.id, offers.reload)}><Trash2 className="size-4" /></Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <FormModal
        open={!!editService}
        onClose={() => setEditService(null)}
        title={editService === "new" ? m.services.new : m.services.edit}
        size="xl"
        fields={serviceFields(m, catOptions, empOptions, renderEmployees)}
        source={editService && editService !== "new" ? ({ ...editService, employees: editService.employee_links } as unknown as Values) : null}
        defaults={{ duration_minutes: 60, buffer_after_minutes: 0, is_active: true, is_bookable_online: true, employees: [] }}
        transform={(p) => ({ ...p, slug: p.slug || "" })}
        onSubmit={(payload) =>
          editService && editService !== "new"
            ? api(`admin/services/${editService.id}/`, { method: "PATCH", body: payload })
            : api("admin/services/", { method: "POST", body: payload })
        }
        onSaved={() => void services.reload()}
      />
      <FormModal
        open={!!editCategory}
        onClose={() => setEditCategory(null)}
        title={editCategory === "new" ? m.services.categoryNew : m.services.categoryEdit}
        fields={categoryFields(m)}
        source={editCategory && editCategory !== "new" ? (editCategory as unknown as Values) : null}
        defaults={{ is_active: true }}
        onSubmit={(payload) =>
          editCategory && editCategory !== "new"
            ? api(`admin/service-categories/${editCategory.id}/`, { method: "PATCH", body: payload })
            : api("admin/service-categories/", { method: "POST", body: payload })
        }
        onSaved={() => { void categories.reload(); void services.reload(); }}
      />
      <FormModal
        open={!!editOffer}
        onClose={() => setEditOffer(null)}
        title={editOffer === "new" ? m.services.offerNew : m.services.offerEdit}
        fields={offerFields(m, svcOptions)}
        source={editOffer && editOffer !== "new" ? (editOffer as unknown as Values) : null}
        defaults={{ discount_type: "percent", discount_value: 10, is_active: true, services: [] }}
        transform={(p) => ({ ...p, discount_value: p.discount_value ?? 0 })}
        onSubmit={(payload) =>
          editOffer && editOffer !== "new"
            ? api(`admin/offers/${editOffer.id}/`, { method: "PATCH", body: payload })
            : api("admin/offers/", { method: "POST", body: payload })
        }
        onSaved={() => void offers.reload()}
      />
    </>
  );
}
