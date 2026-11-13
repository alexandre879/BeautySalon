"use client";

import { Loader2 } from "lucide-react";

import AdminShell from "@/components/admin/AdminShell";
import { AuthProvider } from "@/components/admin/AuthProvider";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider
      fallback={
        <div className="flex min-h-screen items-center justify-center text-a-muted">
          <Loader2 className="size-5 animate-spin" aria-label="Loading" />
        </div>
      }
    >
      <AdminShell>{children}</AdminShell>
    </AuthProvider>
  );
}
