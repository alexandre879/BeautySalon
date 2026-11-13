import type { Metadata } from "next";

import AdminRoot from "@/components/admin/AdminRoot";
import { getAdminMessages, getSiteMessages } from "@/i18n/server";
import type { Locale } from "@/i18n/config";

export const metadata: Metadata = {
  title: { default: "Dashboard", template: "%s · Dashboard" },
  robots: { index: false, follow: false },
};

// Applies the saved theme before first paint (no light/dark flash).
const themeScript = `(function(){try{var t=localStorage.getItem('bs_admin_theme');if(!t){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.currentScript.parentElement.setAttribute('data-theme',t)}catch(e){}})();`;

export default async function AdminLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const [admin, site] = await Promise.all([getAdminMessages(locale), getSiteMessages(locale)]);
  return (
    <div className="admin-root min-h-screen text-[0.875rem]" data-theme="light" suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      <AdminRoot locale={locale as Locale} admin={admin} site={site}>
        {children}
      </AdminRoot>
    </div>
  );
}
