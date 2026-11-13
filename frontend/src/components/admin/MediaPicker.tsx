"use client";

import { Check, ImagePlus, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";

import { useAdminI18n } from "@/i18n/client";
import { api, ApiError } from "@/lib/admin-api";
import type { MediaItem, Paginated } from "@/lib/admin-types";
import { cn } from "@/lib/cn";
import type { Asset } from "@/lib/types";

import { useResource } from "./hooks";
import { Button, EmptyState, errorMessage, LoadingRows, Modal, useFeedback } from "./ui";

export async function uploadImage(file: File, folder = ""): Promise<MediaItem> {
  const form = new FormData();
  form.append("file", file);
  if (folder) form.append("folder", folder);
  return api<MediaItem>("admin/media/", { method: "POST", body: form });
}

export function MediaLibraryModal({ open, onClose, onSelect }: { open: boolean; onClose: () => void; onSelect: (asset: Asset) => void }) {
  const { m, fmt } = useAdminI18n();
  const { toast } = useFeedback();
  const [page, setPage] = useState(1);
  const { data, loading, reload } = useResource<Paginated<MediaItem>>(open ? "admin/media/" : null, { page, page_size: 36 });
  const [selected, setSelected] = useState<MediaItem | null>(null);
  const [uploading, setUploading] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      let last: MediaItem | null = null;
      for (const file of Array.from(files)) last = await uploadImage(file);
      await reload();
      if (last) setSelected(last);
    } catch (err) {
      toast(err instanceof ApiError ? String((err.body.errors?.file as string[] | undefined)?.[0] ?? errorMessage(err, m)) : m.common.errorGeneric, "error");
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={m.website.chooseImage}
      description={m.website.dropHint}
      footer={
        <>
          <Button onClick={onClose}>{m.common.cancel}</Button>
          <Button variant="primary" disabled={!selected} onClick={() => selected && (onSelect(selected.image), onClose())}>
            {m.website.useImage}
          </Button>
        </>
      }
    >
      <div
        className="mb-5 flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-a-line-strong bg-a-raised px-4 py-6 text-center"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void onFiles(e.dataTransfer.files);
        }}
      >
        <Upload className="size-5 text-a-muted" aria-hidden />
        <Button variant="secondary" size="sm" loading={uploading} onClick={() => input.current?.click()}>
          {uploading ? m.common.uploading : m.common.upload}
        </Button>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => onFiles(e.target.files)} />
      </div>
      {loading && !data ? (
        <LoadingRows rows={3} />
      ) : !data?.results.length ? (
        <EmptyState icon={<ImagePlus className="size-5" />} title={m.website.mediaEmpty} />
      ) : (
        <>
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
            {data.results.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setSelected(item)}
                  onDoubleClick={() => (onSelect(item.image), onClose())}
                  className={cn(
                    "group relative block aspect-square w-full overflow-hidden rounded-lg border-2 transition",
                    selected?.id === item.id ? "border-a-accent" : "border-transparent hover:border-a-line-strong",
                  )}
                  title={`${item.original_name} · ${fmt(m.website.dimensions, { w: item.width, h: item.height })}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.image.sm} alt="" loading="lazy" className="size-full object-cover" style={{ background: item.image.color }} />
                  {selected?.id === item.id && (
                    <span className="absolute right-1.5 top-1.5 flex size-5 items-center justify-center rounded-full bg-a-accent text-a-on-accent"><Check className="size-3" strokeWidth={3} /></span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          {data.pages > 1 && (
            <div className="mt-4 flex items-center justify-center gap-2 text-[0.8rem] text-a-muted">
              <Button size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>{m.common.previous}</Button>
              {fmt(m.common.page, { n: page, total: data.pages })}
              <Button size="sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>{m.common.next}</Button>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

/** Form control for an image field: preview + choose/replace/remove. */
export function ImageField({ value, onChange, aspect = "aspect-[4/3]", compact }: { value: Asset | null | undefined; onChange: (v: Asset | null) => void; aspect?: string; compact?: boolean }) {
  const { m } = useAdminI18n();
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("flex gap-3", compact ? "items-center" : "flex-col")}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "group relative overflow-hidden rounded-lg border border-a-line bg-a-raised transition hover:border-a-line-strong",
          compact ? "size-16 shrink-0" : cn("w-full max-w-[260px]", aspect),
        )}
        aria-label={m.website.chooseImage}
      >
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value.sm} alt="" className="size-full object-cover" style={{ background: value.color }} />
        ) : (
          <span className="flex size-full flex-col items-center justify-center gap-1 text-[0.75rem] text-a-faint">
            <ImagePlus className="size-5" aria-hidden />
            {!compact && m.website.chooseImage}
          </span>
        )}
      </button>
      <div className="flex gap-2">
        <Button size="sm" onClick={() => setOpen(true)}>{value ? m.common.change : m.website.chooseImage}</Button>
        {value && <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => onChange(null)}>{m.common.remove}</Button>}
      </div>
      <MediaLibraryModal open={open} onClose={() => setOpen(false)} onSelect={(a) => onChange(a)} />
    </div>
  );
}
