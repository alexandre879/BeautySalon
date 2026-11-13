"use client";

import {
  BarChart3, Building2, CalendarDays, ChevronsUpDown, ClipboardList, ExternalLink, Globe, LayoutDashboard, LogOut,
  Menu, Moon, Scissors, ScrollText, Settings, Sun, Users, UserRound, X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { switchLocalePath } from "@/components/site/LanguageSwitcher";
import { useAdminI18n } from "@/i18n/client";
import { localeShort, locales } from "@/i18n/config";
import { cn } from "@/lib/cn";

import { useAuth } from "./AuthProvider";
import { Avatar, Badge } from "./ui";

type NavItem = { href: string; label: string; icon: typeof LayoutDashboard; perm?: string | string[]; superadmin?: boolean };

function useTheme() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  useEffect(() => {
    const root = document.querySelector(".admin-root");
    setTheme((root?.getAttribute("data-theme") as "light" | "dark") ?? "light");
  }, []);
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.querySelector(".admin-root")?.setAttribute("data-theme", next);
    try {
      localStorage.setItem("bs_admin_theme", next);
    } catch {
      /* ignore */
    }
  };
  return { theme, toggle };
}

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const { m, locale } = useAdminI18n();
  const { me, can, switchTenant, logout } = useAuth();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [switcher, setSwitcher] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const { theme, toggle } = useTheme();
  const userRef = useRef<HTMLDivElement>(null);
  const base = `/${locale}/admin`;

  useEffect(() => setMobileOpen(false), [pathname]);
  useEffect(() => {
    if (!userMenu) return;
    const close = (e: MouseEvent) => userRef.current && !userRef.current.contains(e.target as Node) && setUserMenu(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [userMenu]);

  const groups: { label?: string; items: NavItem[] }[] = [
    {
      items: [
        { href: base, label: m.nav.dashboard, icon: LayoutDashboard, perm: "dashboard.view" },
        { href: `${base}/calendar`, label: m.nav.calendar, icon: CalendarDays, perm: ["appointments.view", "appointments.view_own"] },
        { href: `${base}/appointments`, label: m.nav.appointments, icon: ClipboardList, perm: ["appointments.view", "appointments.view_own"] },
        { href: `${base}/customers`, label: m.nav.customers, icon: Users, perm: "customers.view" },
      ],
    },
    {
      label: m.nav.business,
      items: [
        { href: `${base}/services`, label: m.nav.services, icon: Scissors, perm: "services.manage" },
        { href: `${base}/team`, label: m.nav.team, icon: UserRound, perm: "employees.view" },
        { href: `${base}/website`, label: m.nav.website, icon: Globe, perm: "cms.manage" },
        { href: `${base}/analytics`, label: m.nav.analytics, icon: BarChart3, perm: "analytics.view" },
      ],
    },
    {
      label: m.nav.manage,
      items: [
        { href: `${base}/settings`, label: m.nav.settings, icon: Settings },
        { href: `${base}/audit`, label: m.nav.audit, icon: ScrollText, perm: "audit.view" },
        { href: `${base}/platform`, label: m.nav.platform, icon: Building2, superadmin: true },
      ],
    },
  ];
  const active = me.active;
  // A platform admin who is not acting on a salon only gets the platform console.
  const allowed = (item: NavItem) =>
    item.superadmin
      ? me.user.is_superadmin
      : !!active && (!item.perm || (Array.isArray(item.perm) ? item.perm.some(can) : can(item.perm)));
  const isActive = (href: string) => (href === base ? pathname === base : pathname === href || pathname.startsWith(`${href}/`));
  const multiple = me.memberships.length > 1;

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="px-3 pb-3 pt-4">
        <button
          type="button"
          onClick={() => multiple && setSwitcher((v) => !v)}
          className={cn("flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors", multiple && "hover:bg-a-hover")}
          aria-expanded={switcher}
          aria-label={m.nav.switchSalon}
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-a-accent text-[0.85rem] font-semibold text-a-on-accent">
            {(active?.tenant.name ?? m.nav.platform).slice(0, 1)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[0.875rem] font-semibold">{active?.tenant.name ?? m.nav.platform}</span>
            <span className="flex items-center gap-1.5 text-[0.72rem] text-a-muted">
              {m.roles[active?.role ?? (me.user.is_superadmin ? "superadmin" : "owner")]}
              {active?.tenant.is_demo && <Badge tone="accent" className="px-1.5 py-0 text-[0.62rem]">{m.common.demo}</Badge>}
            </span>
          </span>
          {multiple && <ChevronsUpDown className="size-4 text-a-faint" aria-hidden />}
        </button>
        {switcher && (
          <ul className="mt-1 space-y-0.5 rounded-xl border border-a-line bg-a-panel p-1 shadow-lg">
            {me.memberships.map((ms) => (
              <li key={ms.tenant.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSwitcher(false);
                    void switchTenant(ms.tenant.slug);
                  }}
                  className={cn("flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[0.82rem] hover:bg-a-hover", ms.tenant.slug === active?.tenant.slug && "bg-a-hover font-medium")}
                >
                  <span className="truncate">{ms.tenant.name}</span>
                  <span className="text-[0.7rem] text-a-faint">{m.roles[ms.role]}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4" aria-label={m.nav.menu}>
        {groups.map((g, gi) => {
          const items = g.items.filter(allowed);
          if (!items.length) return null;
          return (
            <div key={gi}>
              {g.label && <p className="mb-1.5 px-2.5 text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-a-faint">{g.label}</p>}
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const on = isActive(item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={on ? "page" : undefined}
                        className={cn(
                          "flex items-center gap-3 rounded-lg px-2.5 py-2 text-[0.85rem] transition-colors",
                          on ? "bg-a-accent-soft font-medium text-a-accent" : "text-a-muted hover:bg-a-hover hover:text-a-text",
                        )}
                      >
                        <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
      <div className="border-t border-a-line p-3">
        <a href={`/${locale}`} target="_blank" rel="noopener noreferrer" className="mb-1 flex items-center gap-3 rounded-lg px-2.5 py-2 text-[0.82rem] text-a-muted hover:bg-a-hover hover:text-a-text">
          <ExternalLink className="size-4" aria-hidden />{m.nav.viewSite}
        </a>
        <div ref={userRef} className="relative">
          <button type="button" onClick={() => setUserMenu((v) => !v)} className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-a-hover" aria-expanded={userMenu}>
            <Avatar name={me.user.full_name || me.user.email} size={30} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[0.82rem] font-medium">{me.user.full_name || me.user.email}</span>
              <span className="block truncate text-[0.72rem] text-a-faint">{me.user.email}</span>
            </span>
          </button>
          {userMenu && (
            <div className="absolute bottom-full left-0 right-0 mb-2 rounded-xl border border-a-line bg-a-panel p-1.5 shadow-xl">
              <Link href={`${base}/settings?tab=account`} className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[0.82rem] hover:bg-a-hover" onClick={() => setUserMenu(false)}>
                <UserRound className="size-4" aria-hidden />{m.nav.account}
              </Link>
              <button type="button" onClick={toggle} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[0.82rem] hover:bg-a-hover">
                {theme === "dark" ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
                {theme === "dark" ? m.nav.themeLight : m.nav.themeDark}
              </button>
              <div className="flex items-center gap-1 px-2.5 py-2">
                <Globe className="mr-1.5 size-4 text-a-muted" aria-hidden />
                {locales.map((l) => (
                  <a
                    key={l}
                    href={switchLocalePath(pathname, l)}
                    className={cn("rounded-md px-2 py-1 text-[0.75rem] font-medium", l === locale ? "bg-a-accent-soft text-a-accent" : "text-a-muted hover:bg-a-hover")}
                    lang={l}
                  >
                    {localeShort[l]}
                  </a>
                ))}
              </div>
              <button type="button" onClick={() => void logout()} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[0.82rem] text-a-danger hover:bg-a-danger-soft">
                <LogOut className="size-4" aria-hidden />{m.nav.logout}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:pl-[252px]">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[252px] border-r border-a-line bg-a-panel lg:block">{sidebar}</aside>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-a-line bg-a-panel/90 px-4 backdrop-blur lg:hidden">
        <button type="button" onClick={() => setMobileOpen(true)} className="-ml-2 flex size-10 items-center justify-center" aria-label={m.nav.menu}>
          <Menu className="size-5" />
        </button>
        <span className="truncate text-[0.9rem] font-semibold">{active?.tenant.name}</span>
        <span className="w-8" />
      </header>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 lg:hidden" onClick={() => setMobileOpen(false)}>
          <aside className="h-full w-[280px] max-w-[85vw] bg-a-panel shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => setMobileOpen(false)} className="absolute left-[calc(min(280px,85vw)+8px)] top-3 flex size-10 items-center justify-center rounded-full bg-a-panel" aria-label={m.common.close}>
              <X className="size-5" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}
      <main className="mx-auto w-full max-w-[1320px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
    </div>
  );
}
