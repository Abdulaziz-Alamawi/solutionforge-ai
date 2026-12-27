"use client";

import { AppShell } from "@/components/layout/app-shell";
import { ProtectedSession } from "@/features/auth/session";

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedSession>
      <AppShell>{children}</AppShell>
    </ProtectedSession>
  );
}
