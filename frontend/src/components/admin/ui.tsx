"use client";

import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, Check, CheckCircle2, ChevronDown, Info, Loader2, X, XCircle } from "lucide-react";
import {
  createContext, forwardRef, useCallback, useContext, useEffect, useId, useMemo, useRef, useState,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";

import { useAdminI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";
import type { AppointmentStatus } from "@/lib/admin-types";
import type { Translated } from "@/lib/types";

/* ------------------------------------------------------------------ Button */
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "subtle";
  size?: "sm" | "md" | "lg" | "icon";
  loading?: boolean;
  icon?: ReactNode;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", loading, icon, className, children, disabled, type = "button", ...rest },
  ref,
) {
  const variants = {
    primary: "bg-a-accent text-a-on-accent hover:opacity-90 border border-transparent shadow-sm",
    secondary: "bg-a-panel text-a-text border border-a-line hover:bg-a-hover hover:border-a-line-strong shadow-[0_1px_0_rgba(0,0,0,0.03)]",
    ghost: "text-a-muted hover:text-a-text hover:bg-a-hover border border-transparent",
    danger: "bg-a-danger text-white hover:opacity-90 border border-transparent",
    subtle: "bg-a-accent-soft text-a-accent hover:opacity-85 border border-transparent",
  }[variant];
  const sizes = { sm: "h-8 px-2.5 text-[0.8rem] gap-1.5", md: "h-9 px-3.5 text-[0.85rem] gap-2", lg: "h-11 px-5 text-[0.9rem] gap-2", icon: "size-9 justify-center" }[size];
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(
        "inline-flex shrink-0 items-center whitespace-nowrap rounded-lg font-medium transition-[background-color,border-color,opacity] disabled:cursor-not-allowed disabled:opacity-55",
        variants,
        sizes,
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});

/* ------------------------------------------------------------------ Inputs */
const fieldBase =
  "w-full rounded-lg border bg-a-panel px-3 text-[0.875rem] text-a-text outline-none transition-[border-color,box-shadow] placeholder:text-a-faint focus:border-a-accent focus:ring-3 focus:ring-a-accent/15 disabled:opacity-60";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function Input({ className, invalid, ...rest }, ref) {
    return <input ref={ref} className={cn(fieldBase, "h-9", invalid ? "border-a-danger" : "border-a-line", className)} {...rest} />;
  },
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(
  function Textarea({ className, invalid, rows = 3, ...rest }, ref) {
    return <textarea ref={ref} rows={rows} className={cn(fieldBase, "py-2 leading-relaxed", invalid ? "border-a-danger" : "border-a-line", className)} {...rest} />;
  },
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }>(
  function Select({ className, invalid, children, ...rest }, ref) {
    return (
      <div className="relative">
        <select ref={ref} className={cn(fieldBase, "h-9 appearance-none pr-9", invalid ? "border-a-danger" : "border-a-line", className)} {...rest}>
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-a-faint" aria-hidden />
      </div>
    );
  },
);

export function Field({
  label, hint, error, children, htmlFor, optional, className,
}: {
  label?: ReactNode;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
  htmlFor?: string;
  optional?: boolean;
  className?: string;
}) {
  const { m } = useAdminI18n();
  return (
    <div className={className}>
      {label && (
        <label htmlFor={htmlFor} className="mb-1.5 flex items-baseline gap-1.5 text-[0.8rem] font-medium text-a-text">
          {label}
          {optional && <span className="text-[0.72rem] font-normal text-a-faint">({m.common.optional})</span>}
        </label>
      )}
      {children}
      {error ? <p className="mt-1.5 text-[0.78rem] text-a-danger" role="alert">{error}</p> : hint ? <p className="mt-1.5 text-[0.78rem] leading-snug text-a-faint">{hint}</p> : null}
    </div>
  );
}

export function Switch({
  checked, onChange, label, hint, disabled, id,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
  id?: string;
}) {
  const auto = useId();
  const sid = id ?? auto;
  return (
    <div className="flex items-start gap-3">
      <button
        id={sid}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-50",
          checked ? "bg-a-accent" : "bg-a-line-strong",
        )}
      >
        <span className={cn("inline-block size-4 rounded-full bg-white shadow transition-transform", checked ? "translate-x-[18px]" : "translate-x-0.5")} />
      </button>
      {(label || hint) && (
        <label htmlFor={sid} className="cursor-pointer select-none">
          {label && <span className="block text-[0.85rem] text-a-text">{label}</span>}
          {hint && <span className="mt-0.5 block text-[0.78rem] leading-snug text-a-faint">{hint}</span>}
        </label>
      )}
    </div>
  );
}

export function Checkbox({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; disabled?: boolean }) {
  return (
    <label className={cn("flex cursor-pointer items-center gap-2.5 text-[0.85rem]", disabled && "opacity-50")}>
      <span
        className={cn(
          "flex size-[18px] items-center justify-center rounded-[5px] border transition-colors",
          checked ? "border-a-accent bg-a-accent text-a-on-accent" : "border-a-line-strong bg-a-panel",
        )}
      >
        {checked && <Check className="size-3" strokeWidth={3} aria-hidden />}
      </span>
      <input type="checkbox" className="sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

/* --------------------------------------------------------- Translated text */
const LANGS = ["ka", "en", "ru"] as const;

export function TranslatedInput({
  value, onChange, multiline, rows = 3, placeholder, invalid, maxLength,
}: {
  value: Translated | undefined;
  onChange: (v: Translated) => void;
  multiline?: boolean;
  rows?: number;
  placeholder?: string;
  invalid?: boolean;
  maxLength?: number;
}) {
  const { m, locale } = useAdminI18n();
  const [lang, setLang] = useState<(typeof LANGS)[number]>(() => (LANGS as readonly string[]).includes(locale) ? (locale as "ka") : "ka");
  const v = value ?? {};
  const set = (text: string) => onChange({ ...v, [lang]: text });
  const anyFilled = LANGS.some((l) => v[l]);
  return (
    <div className={cn("rounded-lg border bg-a-panel focus-within:border-a-accent focus-within:ring-3 focus-within:ring-a-accent/15", invalid ? "border-a-danger" : "border-a-line")}>
      <div className="flex items-center gap-0.5 border-b border-a-line px-1.5 pt-1" role="tablist">
        {LANGS.map((l) => (
          <button
            key={l}
            type="button"
            role="tab"
            aria-selected={lang === l}
            onClick={() => setLang(l)}
            className={cn(
              "relative -mb-px flex items-center gap-1.5 border-b-2 px-2.5 py-1.5 text-[0.75rem] font-medium uppercase tracking-wide transition-colors",
              lang === l ? "border-a-accent text-a-text" : "border-transparent text-a-faint hover:text-a-muted",
            )}
            title={!v[l] && anyFilled ? m.common.missingTranslation : m.common.languages[l]}
          >
            {l}
            <span className={cn("size-1.5 rounded-full", v[l] ? "bg-a-success" : anyFilled ? "bg-a-warning" : "bg-a-line-strong")} aria-hidden />
          </button>
        ))}
      </div>
      {multiline ? (
        <textarea
          rows={rows}
          value={v[lang] ?? ""}
          onChange={(e) => set(e.target.value)}
          placeholder={placeholder}
          maxLength={maxLength}
          lang={lang}
          className="block w-full resize-y rounded-b-lg bg-transparent px-3 py-2 text-[0.875rem] leading-relaxed outline-none placeholder:text-a-faint"
        />
      ) : (
        <input
          value={v[lang] ?? ""}
          onChange={(e) => set(e.target.value)}
          placeholder={placeholder}
          maxLength={maxLength}
          lang={lang}
          className="block h-9 w-full rounded-b-lg bg-transparent px-3 text-[0.875rem] outline-none placeholder:text-a-faint"
        />
      )}
    </div>
  );
}

/** Resolve a translated value for display in the admin UI language. */
export function useTr() {
  const { locale } = useAdminI18n();
  return useCallback(
    (v: Translated | string | null | undefined): string => {
      if (!v) return "";
      if (typeof v === "string") return v;
      return v[locale] || v.en || v.ka || v.ru || "";
    },
    [locale],
  );
}

/* ------------------------------------------------------------------- Panels */
export function Card({ className, children, padded = true }: { className?: string; children: ReactNode; padded?: boolean }) {
  return <div className={cn("rounded-xl border border-a-line bg-a-panel shadow-[0_1px_2px_rgba(0,0,0,0.03)]", padded && "p-5", className)}>{children}</div>;
}

export function CardHeader({ title, description, action }: { title: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-4">
      <div>
        <h2 className="text-[0.95rem] font-semibold text-a-text">{title}</h2>
        {description && <p className="mt-0.5 text-[0.8rem] text-a-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-[1.45rem] font-semibold tracking-tight text-a-text">{title}</h1>
        {description && <p className="mt-1 text-[0.875rem] text-a-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items, className }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode; count?: number }[]; className?: string }) {
  return (
    <div role="tablist" className={cn("no-scrollbar -mx-1 mb-5 flex gap-1 overflow-x-auto border-b border-a-line px-1", className)}>
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          type="button"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={cn(
            "-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-[0.85rem] font-medium transition-colors",
            value === it.value ? "border-a-accent text-a-text" : "border-transparent text-a-muted hover:text-a-text",
          )}
        >
          {it.label}
          {it.count !== undefined && <span className="rounded-full bg-a-hover px-1.5 text-[0.7rem] text-a-muted tabular">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Badge({ tone = "neutral", children, className }: { tone?: "neutral" | "success" | "warning" | "danger" | "info" | "accent"; children: ReactNode; className?: string }) {
  const tones = {
    neutral: "bg-a-hover text-a-muted",
    success: "bg-a-success-soft text-a-success",
    warning: "bg-a-warning-soft text-a-warning",
    danger: "bg-a-danger-soft text-a-danger",
    info: "bg-a-info-soft text-a-info",
    accent: "bg-a-accent-soft text-a-accent",
  }[tone];
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[0.72rem] font-medium", tones, className)}>{children}</span>;
}

export const STATUS_TONE: Record<AppointmentStatus, "warning" | "info" | "success" | "neutral" | "danger"> = {
  pending: "warning",
  confirmed: "info",
  completed: "success",
  cancelled: "neutral",
  no_show: "danger",
};

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  const { m } = useAdminI18n();
  return (
    <Badge tone={STATUS_TONE[status]}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {m.status[status]}
    </Badge>
  );
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {icon && <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-a-hover text-a-muted">{icon}</div>}
      <p className="text-[0.95rem] font-medium text-a-text">{title}</p>
      {description && <p className="mt-1.5 max-w-sm text-[0.85rem] text-a-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-a-hover", className)} />;
}

export function LoadingRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3 p-5" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-10 w-full" />)}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { m } = useAdminI18n();
  const msg = errorMessage(error, m);
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <AlertTriangle className="size-7 text-a-warning" aria-hidden />
      <p className="mt-3 font-medium">{m.common.errorTitle}</p>
      <p className="mt-1 text-[0.85rem] text-a-muted">{msg}</p>
      {onRetry && <Button className="mt-4" onClick={onRetry}>{m.common.retry}</Button>}
    </div>
  );
}

export function errorMessage(error: unknown, m: ReturnType<typeof useAdminI18n>["m"]): string {
  const e = error as { status?: number; body?: { detail?: string; code?: string } };
  if (e?.status === 0) return m.common.networkError;
  if (e?.status === 403) return e.body?.detail && e.body.code !== "permission_denied" ? e.body.detail : m.common.forbidden;
  if (e?.status === 404) return m.common.notFound;
  if (e?.status === 409) return e.body?.detail || m.appointments.conflict;
  if (e?.status === 400) return e.body?.detail || m.common.fixErrors;
  return e?.body?.detail || m.common.errorGeneric;
}

/* -------------------------------------------------------------- Overlays */
function useLockScroll(open: boolean) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);
}

export function Modal({
  open, onClose, title, description, children, footer, size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  useLockScroll(open);
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const t = setTimeout(() => ref.current?.querySelector<HTMLElement>("input, textarea, select, [data-autofocus]")?.focus(), 60);
    return () => {
      document.removeEventListener("keydown", onKey);
      clearTimeout(t);
    };
  }, [open, onClose]);
  const width = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl", xl: "max-w-5xl" }[size];
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div
            ref={ref}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={{ y: 18, opacity: 0, scale: 0.99 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 12, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className={cn("flex max-h-[92vh] w-full flex-col rounded-t-2xl border border-a-line bg-a-panel shadow-2xl sm:rounded-2xl", width)}
          >
            <div className="flex items-start justify-between gap-4 border-b border-a-line px-5 py-4">
              <div>
                <h2 id={titleId} className="text-[1rem] font-semibold">{title}</h2>
                {description && <p className="mt-0.5 text-[0.8rem] text-a-muted">{description}</p>}
              </div>
              <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1"><X className="size-4" /></Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
            {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-a-line bg-a-raised px-5 py-3.5 rounded-b-2xl">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Drawer({ open, onClose, title, children, footer, width = "max-w-xl" }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; width?: string }) {
  useLockScroll(open);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[55] bg-black/30" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.aside
            role="dialog"
            aria-modal="true"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className={cn("absolute inset-y-0 right-0 flex w-full flex-col border-l border-a-line bg-a-panel shadow-2xl", width)}
          >
            <div className="flex items-center justify-between gap-4 border-b border-a-line px-5 py-4">
              <div className="min-w-0 text-[1rem] font-semibold">{title}</div>
              <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X className="size-4" /></Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
            {footer && <div className="flex flex-wrap items-center gap-2 border-t border-a-line bg-a-raised px-5 py-3.5">{footer}</div>}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------- Toasts & confirm */
type Toast = { id: number; tone: "success" | "error" | "info"; text: string };
type ConfirmOpts = { title: string; text?: string; confirmLabel?: string; danger?: boolean };
type FeedbackCtx = { toast: (text: string, tone?: Toast["tone"]) => void; confirm: (opts: ConfirmOpts) => Promise<boolean> };
const Feedback = createContext<FeedbackCtx | null>(null);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const { m } = useAdminI18n();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [pending, setPending] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const seq = useRef(0);

  const toast = useCallback((text: string, tone: Toast["tone"] = "success") => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-3), { id, tone, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "error" ? 6500 : 3500);
  }, []);
  const confirm = useCallback((opts: ConfirmOpts) => new Promise<boolean>((resolve) => setPending({ ...opts, resolve })), []);
  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);
  const close = (v: boolean) => {
    pending?.resolve(v);
    setPending(null);
  };

  return (
    <Feedback.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[80] flex w-[min(92vw,380px)] flex-col gap-2" aria-live="polite">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 30 }}
              className="pointer-events-auto flex items-start gap-3 rounded-xl border border-a-line bg-a-panel px-4 py-3 text-[0.85rem] shadow-xl"
              role={t.tone === "error" ? "alert" : "status"}
            >
              {t.tone === "success" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-a-success" /> : t.tone === "error" ? <XCircle className="mt-0.5 size-4 shrink-0 text-a-danger" /> : <Info className="mt-0.5 size-4 shrink-0 text-a-info" />}
              <span className="flex-1">{t.text}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <Modal
        open={!!pending}
        onClose={() => close(false)}
        size="sm"
        title={pending?.title ?? ""}
        footer={
          <>
            <Button onClick={() => close(false)}>{m.common.cancel}</Button>
            <Button variant={pending?.danger ? "danger" : "primary"} onClick={() => close(true)} data-autofocus>
              {pending?.confirmLabel ?? m.common.confirm}
            </Button>
          </>
        }
      >
        <p className="text-[0.875rem] text-a-muted">{pending?.text}</p>
      </Modal>
    </Feedback.Provider>
  );
}

export function useFeedback(): FeedbackCtx {
  const ctx = useContext(Feedback);
  if (!ctx) throw new Error("FeedbackProvider missing");
  return ctx;
}

/* ------------------------------------------------------------- Misc bits */
export function Avatar({ name, color, src, size = 32 }: { name: string; color?: string; src?: string | null; size?: number }) {
  const initials = name.split(/\s+/).map((p) => p[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  }
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full text-[0.72rem] font-semibold text-white"
      style={{ width: size, height: size, background: color ?? "var(--a-accent)" }}
      aria-hidden
    >
      {initials}
    </span>
  );
}

export function Stat({ label, value, sub, tone }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: "up" | "down" | "flat" }) {
  return (
    <Card>
      <p className="text-[0.78rem] font-medium text-a-muted">{label}</p>
      <p className="mt-2 text-[1.6rem] font-semibold leading-none tracking-tight tabular">{value}</p>
      {sub && (
        <p className={cn("mt-2 text-[0.75rem]", tone === "up" ? "text-a-success" : tone === "down" ? "text-a-danger" : "text-a-faint")}>{sub}</p>
      )}
    </Card>
  );
}
