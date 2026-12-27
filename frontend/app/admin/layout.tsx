"use client";

import { AppShell } from "@/components/layout/app-shell";
import { ProtectedSession } from "@/features/auth/session";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedSession admin>
      <AppShell admin>{children}</AppShell>
    </ProtectedSession>
  );
}
