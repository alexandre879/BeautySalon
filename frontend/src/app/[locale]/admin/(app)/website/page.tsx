"use client";

import {
  ArrowDown, ArrowUp, ExternalLink, Eye, EyeOff, Image as ImageIcon, LayoutTemplate, MessageSquareQuote, Pencil, Plus,
  Star, Trash2, Upload, X,
} from "lucide-react";
import { useRef, useState } from "react";

import { CrudList } from "@/components/admin/CrudList";
import { invalidate, useResource } from "@/components/admin/hooks";
import { uploadImage } from "@/components/admin/MediaPicker";
import { FormModal, type FieldDef, type Values } from "@/components/admin/SchemaForm";
import {
  Badge, Button, Card, CardHeader, EmptyState, Input, LoadingRows, Modal, PageHeader, Select, Switch, Tabs,
  TranslatedInput, errorMessage, useFeedback, useTr,
} from "@/components/admin/ui";
import { useAdminI18n } from "@/i18n/client";
import { api } from "@/lib/admin-api";
import type { AdminEmployee, AdminService, MediaItem, Paginated } from "@/lib/admin-types";
import type { Asset, Translated } from "@/lib/types";
import { cn } from "@/lib/cn";

type M = ReturnType<typeof useAdminI18n>["m"];
type Kind = keyof M["website"]["kinds"];
type SectionItem = { id?: number; value: string; title: Translated; text: Translated; icon: string; order?: number };
type Section = {
  id: number; kind: Kind; order: number; is_enabled: boolean; anchor: string; eyebrow: Translated; title: Translated;
  subtitle: Translated; body: Translated; primary_button_label: Translated; primary_button_link: string;
  secondary_button_label: Translated; secondary_button_link: string; image: Asset | null; image_secondary: Asset | null;
  background: string; items_limit: number | null; items: SectionItem[];
};
type GalleryImage = { id: number; image: Asset; before_image: Asset | null; category: number | null; caption: Translated; service: number | null; employee: number | null; is_featured: boolean; is_published: boolean; order: number };

const ICONS = ["sparkles", "shield-check", "clock", "heart", "leaf", "star", "gem", "scissors", "award", "users", "coffee", "flower", "map-pin"];
const WITH_BUTTONS: Kind[] = ["hero", "about", "booking_cta", "text", "featured_services", "gallery"];
const WITH_IMAGE: Kind[] = ["hero", "about", "booking_cta", "text"];
const WITH_BODY: Kind[] = ["about", "text"];
const WITH_ITEMS: Kind[] = ["hero", "about", "features"];
const WITH_LIMIT: Kind[] = ["featured_services", "categories", "specialists", "gallery", "offers", "testimonials", "faq"];

function ItemsEditor({ value, onChange, m }: { value: SectionItem[]; onChange: (v: SectionItem[]) => void; m: M }) {
  const items = value ?? [];
  const set = (i: number, patch: Partial<SectionItem>) => onChange(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  return (
    <div className="space-y-3">
      {items.map((it, i) => (
        <div key={it.id ?? `n${i}`} className="rounded-lg border border-a-line p-3">
          <div className="mb-2 flex items-center gap-2">
            <Input value={it.value} onChange={(e) => set(i, { value: e.target.value })} placeholder={m.website.itemValue} className="w-40" />
            <Select value={it.icon} onChange={(e) => set(i, { icon: e.target.value })} className="w-40" aria-label={m.website.itemIcon}>
              <option value="">{m.website.itemIcon}</option>
              {ICONS.map((ic) => <option key={ic} value={ic}>{ic}</option>)}
            </Select>
            <Button size="icon" variant="ghost" className="ml-auto size-8 text-a-danger" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label={m.common.remove}><X className="size-4" /></Button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <TranslatedInput value={it.title} onChange={(v) => set(i, { title: v })} placeholder={m.website.itemTitle} />
            <TranslatedInput value={it.text} onChange={(v) => set(i, { text: v })} placeholder={m.website.itemText} />
          </div>
        </div>
      ))}
      <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => onChange([...items, { value: "", title: {}, text: {}, icon: "" }])}>{m.website.addItem}</Button>
    </div>
  );
}

function sectionFields(m: M, kind: Kind): FieldDef[] {
  const f: FieldDef[] = [
    { name: "eyebrow", type: "translated", label: m.website.eyebrow },
    { name: "title", type: "translated", label: m.website.sectionTitle, hint: m.website.titleHint },
    { name: "subtitle", type: "translated", label: m.website.subtitle, multiline: true, rows: 2 },
  ];
  if (WITH_BODY.includes(kind)) f.push({ name: "body", type: "translated", label: m.website.body, multiline: true, rows: 6 });
  if (WITH_IMAGE.includes(kind)) {
    f.push({ name: "image", type: "image", label: m.website.image, span: 1 });
    if (kind === "hero" || kind === "about") f.push({ name: "image_secondary", type: "image", label: m.website.imageSecondary, span: 1 });
  }
  if (WITH_BUTTONS.includes(kind)) {
    f.push({ name: "h_primary", type: "heading", label: m.website.primaryButton });
    f.push({ name: "primary_button_label", type: "translated", label: m.website.buttonLabel, span: 1 });
    f.push({ name: "primary_button_link", type: "text", label: m.website.buttonLink, hint: m.website.linkHint, span: 1, placeholder: "/book" });
    if (kind === "hero") {
      f.push({ name: "h_secondary", type: "heading", label: m.website.secondaryButton });
      f.push({ name: "secondary_button_label", type: "translated", label: m.website.buttonLabel, span: 1 });
      f.push({ name: "secondary_button_link", type: "text", label: m.website.buttonLink, span: 1, placeholder: "/services" });
    }
  }
  if (WITH_ITEMS.includes(kind)) {
    f.push({ name: "items", type: "custom", label: m.website.items, render: (v, set) => <ItemsEditor value={v as SectionItem[]} onChange={set} m={m} /> });
  }
  f.push({ name: "h_layout", type: "heading", label: m.website.background });
  if (kind !== "hero" && kind !== "booking_cta") {
    f.push({ name: "background", type: "select", label: m.website.background, span: 1, options: (["default", "muted", "dark", "accent"] as const).map((b) => ({ value: b, label: m.website.backgrounds[b] })) });
  }
  if (WITH_LIMIT.includes(kind)) f.push({ name: "items_limit", type: "number", label: m.website.itemsLimit, min: 1, max: 48, optional: true, span: 1 });
  f.push({ name: "anchor", type: "text", label: m.website.anchor, optional: true, span: 1, placeholder: kind.replace(/_/g, "-") });
  f.push({ name: "is_enabled", type: "switch", label: m.website.visible, span: 1 });
  return f;
}

function SectionsTab({ m }: { m: M }) {
  const tr = useTr();
  const { toast, confirm } = useFeedback();
  const { data, reload, mutate } = useResource<Section[]>("admin/sections/");
  const [editing, setEditing] = useState<Section | null>(null);
  const [adding, setAdding] = useState(false);

  const patch = async (s: Section, body: Partial<Section>) => {
    mutate((list) => (list ?? []).map((x) => (x.id === s.id ? { ...x, ...body } : x)));
    try {
      await api(`admin/sections/${s.id}/`, { method: "PATCH", body });
    } catch (err) {
      toast(errorMessage(err, m), "error");
      void reload();
    }
  };
  const move = async (i: number, dir: -1 | 1) => {
    if (!data) return;
    const ids = data.map((s) => s.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    await api("admin/sections/reorder/", { method: "POST", body: { ids } });
    void reload();
  };
  const add = async (kind: Kind) => {
    setAdding(false);
    try {
      const created = await api<Section>("admin/sections/", { method: "POST", body: { kind, order: data?.length ?? 0, is_enabled: true } });
      await reload();
      setEditing(created);
    } catch (err) {
      toast(errorMessage(err, m), "error");
    }
  };

  return (
    <>
      <Card padded={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <p className="max-w-2xl text-[0.85rem] text-a-muted">{m.website.sectionsIntro}</p>
          <Button variant="primary" size="sm" icon={<Plus className="size-3.5" />} onClick={() => setAdding(true)}>{m.website.addSection}</Button>
        </div>
        {!data ? <LoadingRows /> : (
          <ol className="divide-y divide-a-line border-t border-a-line">
            {data.map((s, i) => (
              <li key={s.id} className={cn("flex items-center gap-3 px-5 py-3", !s.is_enabled && "bg-a-raised")}>
                <span className="w-6 text-center text-[0.8rem] tabular text-a-faint">{i + 1}</span>
                <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-a-hover text-a-faint">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {s.image ? <img src={s.image.sm} alt="" className="size-full object-cover" /> : <LayoutTemplate className="size-4" />}
                </span>
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing(s)}>
                  <span className="flex items-center gap-2">
                    <span className={cn("font-medium", !s.is_enabled && "text-a-muted")}>{m.website.kinds[s.kind]}</span>
                    {!s.is_enabled && <Badge>{m.website.hidden}</Badge>}
                  </span>
                  <span className="block truncate text-[0.78rem] text-a-muted">{tr(s.title).replace(/\*/g, "") || "—"}</span>
                </button>
                <Button size="icon" variant="ghost" className="size-8" title={s.is_enabled ? m.website.visible : m.website.hidden} onClick={() => patch(s, { is_enabled: !s.is_enabled })}>
                  {s.is_enabled ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                </Button>
                <Button size="icon" variant="ghost" className="size-8" disabled={i === 0} aria-label={m.common.moveUp} onClick={() => move(i, -1)}><ArrowUp className="size-4" /></Button>
                <Button size="icon" variant="ghost" className="size-8" disabled={i === data.length - 1} aria-label={m.common.moveDown} onClick={() => move(i, 1)}><ArrowDown className="size-4" /></Button>
                <Button size="icon" variant="ghost" className="size-8" aria-label={m.common.edit} onClick={() => setEditing(s)}><Pencil className="size-4" /></Button>
                <Button size="icon" variant="ghost" className="size-8 text-a-danger" aria-label={m.common.delete} onClick={async () => {
                  if (!(await confirm({ title: m.common.deleteTitle, text: m.common.deleteText, danger: true, confirmLabel: m.common.delete }))) return;
                  await api(`admin/sections/${s.id}/`, { method: "DELETE" });
                  toast(m.common.deleted);
                  void reload();
                }}><Trash2 className="size-4" /></Button>
              </li>
            ))}
          </ol>
        )}
      </Card>
      <Modal open={adding} onClose={() => setAdding(false)} title={m.website.addSection} size="md">
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(m.website.kinds) as Kind[]).map((k) => (
            <button key={k} type="button" onClick={() => add(k)} className="rounded-lg border border-a-line px-3 py-3 text-left text-[0.85rem] hover:border-a-accent hover:bg-a-accent-soft">{m.website.kinds[k]}</button>
          ))}
        </div>
      </Modal>
      {editing && (
        <FormModal
          open
          onClose={() => setEditing(null)}
          title={`${m.website.editSection}: ${m.website.kinds[editing.kind]}`}
          size="xl"
          fields={sectionFields(m, editing.kind)}
          source={editing as unknown as Values}
          transform={(p) => ({ ...p, items: Array.isArray(p.items) ? (p.items as SectionItem[]).map((it, i) => ({ ...it, order: i })) : undefined })}
          onSubmit={(payload) => api(`admin/sections/${editing.id}/`, { method: "PATCH", body: payload })}
          onSaved={() => void reload()}
        />
      )}
    </>
  );
}

function GalleryTab({ m }: { m: M }) {
  const tr = useTr();
  const { toast, confirm } = useFeedback();
  const { data, reload, mutate } = useResource<GalleryImage[]>("admin/gallery/");
  const { data: cats, reload: reloadCats } = useResource<{ id: number; name: Translated; slug: string }[]>("admin/gallery-categories/");
  const { data: services } = useResource<AdminService[]>("admin/services/");
  const { data: employees } = useResource<AdminEmployee[]>("admin/employees/");
  const [editing, setEditing] = useState<GalleryImage | null>(null);
  const [uploading, setUploading] = useState(false);
  const [filter, setFilter] = useState<string>("");
  const input = useRef<HTMLInputElement>(null);

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const asset = await uploadImage(file, "gallery");
        await api("admin/gallery/", { method: "POST", body: { image: asset.id, category: filter ? Number(filter) : null, order: 0, is_published: true } });
      }
      toast(m.common.created);
      await reload();
    } catch (err) {
      toast(errorMessage(err, m), "error");
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
    }
  };
  const toggle = async (g: GalleryImage, key: "is_published" | "is_featured") => {
    mutate((list) => (list ?? []).map((x) => (x.id === g.id ? { ...x, [key]: !g[key] } : x)));
    await api(`admin/gallery/${g.id}/`, { method: "PATCH", body: { [key]: !g[key] } }).catch(() => reload());
  };
  const list = (data ?? []).filter((g) => !filter || String(g.category) === filter);

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title={m.website.tabGallery}
          action={
            <div className="flex gap-2">
              <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="w-44">
                <option value="">{m.common.all}</option>
                {(cats ?? []).map((c) => <option key={c.id} value={c.id}>{tr(c.name)}</option>)}
              </Select>
              <Button variant="primary" size="md" icon={<Upload className="size-4" />} loading={uploading} onClick={() => input.current?.click()}>{m.website.galleryUpload}</Button>
              <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => upload(e.target.files)} />
            </div>
          }
        />
        {!data ? <LoadingRows rows={3} /> : !list.length ? <EmptyState icon={<ImageIcon className="size-5" />} title={m.website.galleryEmpty} /> : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {list.map((g) => (
              <li key={g.id} className={cn("group relative overflow-hidden rounded-xl border border-a-line", !g.is_published && "opacity-50")}>
                <button type="button" onClick={() => setEditing(g)} className="block aspect-square w-full">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.image.sm} alt="" className="size-full object-cover" style={{ background: g.image.color }} />
                </button>
                <div className="absolute inset-x-0 top-0 flex justify-between p-1.5">
                  <span className="flex gap-1">
                    {g.before_image && <Badge tone="info" className="bg-a-panel/90">B/A</Badge>}
                  </span>
                  <span className="flex gap-1 opacity-0 transition group-hover:opacity-100">
                    <button type="button" onClick={() => toggle(g, "is_featured")} className="flex size-7 items-center justify-center rounded-full bg-a-panel/90" aria-label={m.website.featured}><Star className={cn("size-3.5", g.is_featured && "fill-current text-a-warning")} /></button>
                    <button type="button" onClick={() => toggle(g, "is_published")} className="flex size-7 items-center justify-center rounded-full bg-a-panel/90" aria-label={m.website.published}>{g.is_published ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}</button>
                    <button type="button" onClick={async () => {
                      if (!(await confirm({ title: m.common.deleteTitle, danger: true, confirmLabel: m.common.delete }))) return;
                      await api(`admin/gallery/${g.id}/`, { method: "DELETE" });
                      void reload();
                    }} className="flex size-7 items-center justify-center rounded-full bg-a-panel/90 text-a-danger" aria-label={m.common.delete}><Trash2 className="size-3.5" /></button>
                  </span>
                </div>
                <p className="truncate px-2.5 py-2 text-[0.75rem] text-a-muted">{tr(g.caption) || "—"}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <CrudList
        path="gallery-categories"
        title={m.website.galleryCategories}
        newLabel={m.website.newCategory}
        editLabel={m.common.edit}
        empty={m.common.noResults}
        sortable
        fields={[{ name: "name", type: "translated", label: m.common.name }, { name: "slug", type: "text", label: "Slug", hint: m.services.slugHint }]}
        transform={(p, v) => ({ ...p, slug: String(v.slug || "").trim() || String((v.name as Translated)?.en || (v.name as Translated)?.ka || "category").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `category-${Date.now()}` })}
        renderRow={(c) => <span className="font-medium">{tr(c.name as Translated)}</span>}
      />
      {editing && (
        <FormModal
          open
          onClose={() => { setEditing(null); void reloadCats(); }}
          title={m.website.editPhoto}
          fields={[
            { name: "image", type: "image", label: m.website.image, span: 1 },
            { name: "before_image", type: "image", label: m.website.beforeImage, hint: m.website.beforeHint, span: 1 },
            { name: "caption", type: "translated", label: m.website.caption },
            { name: "category", type: "select", label: m.website.category, allowEmpty: "—", numeric: true, span: 1, options: (cats ?? []).map((c) => ({ value: c.id, label: tr(c.name) })) },
            { name: "service", type: "select", label: m.website.linkedService, allowEmpty: "—", numeric: true, span: 1, options: (services ?? []).map((s) => ({ value: s.id, label: tr(s.name) })) },
            { name: "employee", type: "select", label: m.website.linkedSpecialist, allowEmpty: "—", numeric: true, span: 1, options: (employees ?? []).map((e) => ({ value: e.id, label: tr(e.name) })) },
            { name: "is_featured", type: "switch", label: m.website.featured, span: 1 },
            { name: "is_published", type: "switch", label: m.website.published, span: 1 },
          ]}
          source={editing as unknown as Values}
          onSubmit={(payload) => api(`admin/gallery/${editing.id}/`, { method: "PATCH", body: payload })}
          onSaved={() => void reload()}
        />
      )}
    </div>
  );
}

function SeoTab({ m }: { m: M }) {
  const tr = useTr();
  const { data, reload } = useResource<{ id: number; page: string; title: Translated; description: Translated; og_image: Asset | null; noindex: boolean }[]>("admin/seo/");
  const [editing, setEditing] = useState<string | null>(null);
  const pages = Object.keys(m.website.seoPages) as (keyof M["website"]["seoPages"])[];
  const current = data?.find((p) => p.page === editing);
  return (
    <Card padded={false}>
      <p className="px-5 py-4 text-[0.85rem] text-a-muted">{m.website.seoIntro}</p>
      <ul className="divide-y divide-a-line border-t border-a-line">
        {pages.map((p) => {
          const entry = data?.find((x) => x.page === p);
          return (
            <li key={p}>
              <button type="button" onClick={() => setEditing(p)} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-a-hover">
                <span className="w-36 shrink-0 font-medium">{m.website.seoPages[p]}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.84rem]">{tr(entry?.title) || <span className="text-a-faint">—</span>}</span>
                  <span className="block truncate text-[0.76rem] text-a-muted">{tr(entry?.description)}</span>
                </span>
                {entry?.noindex && <Badge tone="warning">noindex</Badge>}
                <Pencil className="size-4 text-a-faint" />
              </button>
            </li>
          );
        })}
      </ul>
      {editing && (
        <FormModal
          open
          onClose={() => setEditing(null)}
          title={`SEO · ${m.website.seoPages[editing as keyof M["website"]["seoPages"]]}`}
          fields={[
            { name: "title", type: "translated", label: m.website.metaTitle, maxLength: 70 },
            { name: "description", type: "translated", label: m.website.metaDescription, multiline: true, rows: 3, maxLength: 200 },
            { name: "og_image", type: "image", label: m.website.ogImage },
            { name: "noindex", type: "switch", label: m.website.noindex },
          ]}
          source={current as unknown as Values}
          onSubmit={(payload) =>
            current ? api(`admin/seo/${current.id}/`, { method: "PATCH", body: payload }) : api("admin/seo/", { method: "POST", body: { ...payload, page: editing } })
          }
          onSaved={() => void reload()}
        />
      )}
    </Card>
  );
}

function MediaTab({ m }: { m: M }) {
  const { fmt } = useAdminI18n();
  const { toast, confirm } = useFeedback();
  const [page, setPage] = useState(1);
  const { data, reload } = useResource<Paginated<MediaItem>>("admin/media/", { page, page_size: 40 });
  const [editing, setEditing] = useState<MediaItem | null>(null);
  const [uploading, setUploading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <Card>
      <CardHeader
        title={m.website.tabMedia}
        description={m.website.mediaIntro}
        action={
          <>
            <Button variant="primary" icon={<Upload className="size-4" />} loading={uploading} onClick={() => input.current?.click()}>{m.common.upload}</Button>
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={async (e) => {
              const files = e.target.files;
              if (!files?.length) return;
              setUploading(true);
              try { for (const f of Array.from(files)) await uploadImage(f); await reload(); } catch (err) { toast(errorMessage(err, m), "error"); } finally { setUploading(false); }
            }} />
          </>
        }
      />
      {!data ? <LoadingRows rows={3} /> : !data.results.length ? <EmptyState icon={<ImageIcon className="size-5" />} title={m.website.mediaEmpty} /> : (
        <>
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {data.results.map((it) => (
              <li key={it.id}>
                <button type="button" onClick={() => setEditing(it)} className="group block w-full text-left">
                  <span className="block aspect-square overflow-hidden rounded-lg border border-a-line">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={it.image.sm} alt="" className="size-full object-cover transition group-hover:scale-105" style={{ background: it.image.color }} />
                  </span>
                  <span className="mt-1 block truncate text-[0.72rem] text-a-muted">{it.original_name}</span>
                  <span className="block text-[0.68rem] text-a-faint">{fmt(m.website.dimensions, { w: it.width, h: it.height })}</span>
                </button>
              </li>
            ))}
          </ul>
          {data.pages > 1 && (
            <div className="mt-4 flex items-center justify-end gap-2 text-[0.8rem] text-a-muted">
              {fmt(m.common.page, { n: page, total: data.pages })}
              <Button size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>{m.common.previous}</Button>
              <Button size="sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>{m.common.next}</Button>
            </div>
          )}
        </>
      )}
      {editing && (
        <FormModal
          open
          onClose={() => setEditing(null)}
          title={editing.original_name}
          size="md"
          fields={[{ name: "alt", type: "translated", label: m.website.alt, hint: m.website.altHint }]}
          source={editing as unknown as Values}
          onSubmit={(payload) => api(`admin/media/${editing.id}/`, { method: "PATCH", body: payload })}
          onSaved={() => void reload()}
          extra={() => (
            <div className="mt-5 flex items-center justify-between border-t border-a-line pt-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={editing.image.sm} alt="" className="h-24 rounded-lg" />
              <Button variant="ghost" className="text-a-danger" icon={<Trash2 className="size-4" />} onClick={async () => {
                if (!(await confirm({ title: m.common.deleteTitle, text: m.common.deleteText, danger: true, confirmLabel: m.common.delete }))) return;
                try { await api(`admin/media/${editing.id}/`, { method: "DELETE" }); setEditing(null); void reload(); } catch (err) { toast(errorMessage(err, m), "error"); }
              }}>{m.common.delete}</Button>
            </div>
          )}
        />
      )}
    </Card>
  );
}

export default function WebsitePage() {
  const { m, locale } = useAdminI18n();
  const tr = useTr();
  const [tab, setTab] = useState<"sections" | "gallery" | "content" | "navigation" | "seo" | "media">("sections");
  const linkFields = (labelKey: "label" | "text"): FieldDef[] => labelKey === "label"
    ? [
        { name: "label", type: "translated", label: m.website.label },
        { name: "link", type: "text", label: m.website.link, hint: m.website.linkHint, placeholder: "/services" },
        { name: "open_in_new_tab", type: "switch", label: m.website.newTab, span: 1 },
        { name: "is_visible", type: "switch", label: m.website.visible, span: 1 },
      ]
    : [];

  return (
    <>
      <PageHeader
        title={m.website.title}
        actions={<a href={`/${locale}`} target="_blank" rel="noopener noreferrer"><Button icon={<ExternalLink className="size-4" />}>{m.website.openWebsite}</Button></a>}
      />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: "sections", label: m.website.tabSections },
          { value: "gallery", label: m.website.tabGallery },
          { value: "content", label: m.website.tabContent },
          { value: "navigation", label: m.website.tabNavigation },
          { value: "seo", label: m.website.tabSeo },
          { value: "media", label: m.website.tabMedia },
        ]}
      />
      {tab === "sections" && <SectionsTab m={m} />}
      {tab === "gallery" && <GalleryTab m={m} />}
      {tab === "content" && (
        <div className="grid gap-5 xl:grid-cols-2">
          <CrudList
            path="testimonials"
            title={m.website.testimonials}
            newLabel={m.website.newTestimonial}
            editLabel={m.common.edit}
            empty={m.website.testimonialsEmpty}
            icon={<MessageSquareQuote className="size-5" />}
            sortable
            fields={[
              { name: "author_name", type: "text", label: m.website.author, span: 1 },
              { name: "rating", type: "select", label: m.website.rating, numeric: true, span: 1, options: [5, 4, 3, 2, 1].map((n) => ({ value: n, label: "★".repeat(n) })) },
              { name: "author_detail", type: "translated", label: m.website.authorDetail },
              { name: "text", type: "translated", label: m.website.text, multiline: true, rows: 4 },
              { name: "source", type: "text", label: m.website.reviewSource, optional: true, span: 1, placeholder: "Google" },
              { name: "photo", type: "image", label: m.team.photo, span: 1 },
              { name: "is_published", type: "switch", label: m.website.published },
            ]}
            defaults={{ rating: 5, is_published: true }}
            renderRow={(t) => (
              <span>
                <span className="flex items-center gap-2 font-medium">{String(t.author_name)} <span className="text-[0.75rem] text-a-warning">{"★".repeat(Number(t.rating))}</span>{!t.is_published && <Badge>{m.website.hidden}</Badge>}</span>
                <span className="block truncate text-[0.78rem] text-a-muted">{tr(t.text as Translated)}</span>
              </span>
            )}
          />
          <CrudList
            path="faq"
            title={m.website.faq}
            newLabel={m.website.newFaq}
            editLabel={m.common.edit}
            empty={m.website.faqEmpty}
            sortable
            fields={[
              { name: "question", type: "translated", label: m.website.question },
              { name: "answer", type: "translated", label: m.website.answer, multiline: true, rows: 4 },
              { name: "is_published", type: "switch", label: m.website.published },
            ]}
            defaults={{ is_published: true }}
            renderRow={(f) => <span className="block truncate font-medium">{tr(f.question as Translated)}</span>}
          />
        </div>
      )}
      {tab === "navigation" && (
        <div className="space-y-5">
          <div className="grid gap-5 xl:grid-cols-2">
            {(["header", "footer"] as const).map((loc) => (
              <CrudList
                key={loc}
                path="navigation"
                title={loc === "header" ? m.website.navHeader : m.website.navFooter}
                description={m.website.navEmpty}
                newLabel={m.website.newLink}
                editLabel={m.common.edit}
                empty={m.website.navEmpty}
                sortable
                filter={(n) => n.location === loc}
                fields={linkFields("label")}
                defaults={{ is_visible: true }}
                transform={(p) => ({ ...p, location: loc })}
                renderRow={(n) => (
                  <span className="flex items-center gap-2">
                    <span className="font-medium">{tr(n.label as Translated)}</span>
                    <span className="truncate font-mono text-[0.75rem] text-a-faint">{String(n.link)}</span>
                    {!n.is_visible && <Badge>{m.website.hidden}</Badge>}
                  </span>
                )}
              />
            ))}
          </div>
          <CrudList
            path="banners"
            title={m.website.banners}
            newLabel={m.website.newBanner}
            editLabel={m.common.edit}
            empty={m.website.bannersEmpty}
            fields={[
              { name: "text", type: "translated", label: m.website.bannerText, maxLength: 160 },
              { name: "link_label", type: "translated", label: m.website.linkLabel, span: 1 },
              { name: "link", type: "text", label: m.website.link, hint: m.website.linkHint, span: 1, optional: true },
              { name: "style", type: "select", label: m.website.style, span: 1, options: (["dark", "accent", "light"] as const).map((s) => ({ value: s, label: m.website.styles[s] })) },
              { name: "is_active", type: "switch", label: m.common.active, span: 1 },
              { name: "starts_at", type: "datetime", label: m.website.startsAt, optional: true, span: 1 },
              { name: "ends_at", type: "datetime", label: m.website.endsAt, optional: true, span: 1 },
            ]}
            defaults={{ style: "dark", is_active: true }}
            renderRow={(b) => (
              <span className="flex items-center gap-2">
                <span className="truncate font-medium">{tr(b.text as Translated)}</span>
                {b.is_active ? <Badge tone="success">{m.common.active}</Badge> : <Badge>{m.common.inactive}</Badge>}
              </span>
            )}
          />
        </div>
      )}
      {tab === "seo" && <SeoTab m={m} />}
      {tab === "media" && <MediaTab m={m} />}
    </>
  );
}


