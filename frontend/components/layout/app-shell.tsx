"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity, ArrowLeft, BookOpen, Bot, ChevronRight, FileSearch, FileText, FolderKanban,
  Gauge, LayoutDashboard, ListChecks, LogOut, Menu, Network, Plus, Search, Settings,
  ShieldCheck, SlidersHorizontal, Users, type LucideIcon,
} from "lucide-react";
import { Brand } from "./brand";
import { Notifications } from "./notifications";
import { useSession } from "@/features/auth/session";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { ErrorState } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { useApi } from "@/hooks/use-api";
import type { Trial } from "@/types/api";
import { cn, formatDate, initials } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

const groups: { label: string; items: NavItem[] }[] = [
  {
    label: "Workspace",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/projects", label: "Projects", icon: FolderKanban },
      { href: "/new-solution", label: "New Solution", icon: Plus },
    ],
  },
  {
    label: "Engineering",
    items: [
      { href: "/rfp-analysis", label: "RFP Analysis", icon: FileSearch },
      { href: "/solution-architect", label: "Solution Architect", icon: Network },
      { href: "/product-research", label: "Product Research", icon: Search },
      { href: "/bom", label: "Bill of Materials", icon: ListChecks },
      { href: "/proposals", label: "Proposals", icon: FileText },
      { href: "/knowledge", label: "Knowledge Base", icon: BookOpen },
      { href: "/activity", label: "Agent Activity", icon: Bot },
    ],
  },
  {
    label: "Account",
    items: [
      { href: "/usage", label: "Usage & Trial", icon: Gauge },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

const adminGroups: { label: string; items: NavItem[] }[] = [
  {
    label: "Administration",
    items: [
      { href: "/admin", label: "Overview", icon: LayoutDashboard },
      { href: "/admin/users", label: "Users", icon: Users },
      { href: "/admin/trials", label: "Trials", icon: Gauge },
      { href: "/admin/usage", label: "Usage Monitoring", icon: Activity },
      { href: "/admin/agents", label: "Agents", icon: Bot },
      { href: "/admin/settings", label: "Platform Settings", icon: SlidersHorizontal },
      { href: "/admin/audit", label: "Audit & Activity", icon: ShieldCheck },
    ],
  },
];

function isActive(pathname: string, href: string) {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ children, admin = false }: { children: React.ReactNode; admin?: boolean }) {
  const pathname = usePathname();
  const { user, logout } = useSession();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const trial = useApi<Trial>("/trial/status");
  const action = useAction();
  const navigation = admin ? adminGroups : groups;
  const current = navigation.flatMap((group) => group.items).find((item) => isActive(pathname, item.href));

  const [previousPath, setPreviousPath] = React.useState(pathname);
  if (previousPath !== pathname) {
    setPreviousPath(pathname);
    setMobileOpen(false);
  }

  const sidebar = (
    <div className="flex h-full flex-col bg-[#0f172a] text-slate-300">
      <div className="flex h-16 shrink-0 items-center px-5">
        <Brand dark href={admin ? "/admin" : "/dashboard"} />
      </div>
      <nav aria-label={admin ? "Administration" : "Main navigation"} className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {navigation.map((group) => (
          <div key={group.label}>
            <p className="mb-2 px-3 text-[10px] font-semibold tracking-[0.14em] text-slate-400 uppercase">{group.label}</p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = isActive(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors",
                        active ? "bg-indigo-500/20 text-white ring-1 ring-indigo-400/20 ring-inset" : "text-slate-300 hover:bg-white/5 hover:text-white",
                      )}
                    >
                      <item.icon className={cn("size-4", active ? "text-indigo-300" : "text-slate-400")} aria-hidden="true" />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {admin ? (
          <Link href="/dashboard" className="flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium hover:bg-white/5">
            <ArrowLeft className="size-4" /> Back to workspace
          </Link>
        ) : user.role === "admin" ? (
          <Link href="/admin" className="flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium text-slate-300 hover:bg-white/5 hover:text-white">
            <ShieldCheck className="size-4 text-slate-400" /> Administration
          </Link>
        ) : null}
      </nav>
      {!admin && trial.data && (
        <Link href="/usage" className="mx-3 mb-3 block rounded-xl border border-white/10 bg-white/5 p-3.5 hover:bg-white/10">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-white">Free trial</span>
            <span className={trial.data.status === "active" ? "text-emerald-300" : "text-amber-300"}>
              {trial.data.status === "active" ? "Active" : trial.data.status === "expired" ? "Expired" : "Inactive"}
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">
            {trial.data.projects.remaining} {trial.data.projects.remaining === 1 ? "project" : "projects"} · {trial.data.analyses.remaining} {trial.data.analyses.remaining === 1 ? "analysis" : "analyses"} remaining
          </p>
          {trial.data.expires_at && <p className="mt-1 text-xs text-slate-400">Ends {formatDate(trial.data.expires_at)}</p>}
        </Link>
      )}
      <div className="flex items-center gap-3 border-t border-white/10 p-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-700 text-xs font-semibold text-white">
          {initials(user.full_name)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-white">{user.full_name}</p>
          <p className="truncate text-xs text-slate-400">{user.organization_name}</p>
        </div>
        <button
          type="button"
          aria-label="Sign out"
          title="Sign out"
          disabled={action.pending}
          onClick={() => void action.run(logout)}
          className="rounded-md p-2 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-50"
        >
          <LogOut className="size-4" />
        </button>
      </div>
      {action.error && <div className="p-3"><ErrorState error={action.error} /></div>}
    </div>
  );

  return (
    <div className="min-h-screen">
      <a href="#main-content" className="sr-only z-[100] rounded bg-white p-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Skip to content
      </a>
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{sidebar}</aside>
      <Dialog open={mobileOpen} onOpenChange={setMobileOpen} title="Navigation" side>
        {sidebar}
      </Dialog>
      <div className="lg:pl-64">
        <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2">
            <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation" onClick={() => setMobileOpen(true)}>
              <Menu />
            </Button>
            <span className="hidden truncate text-sm text-slate-500 sm:inline">{admin ? "Administration" : user.organization_name}</span>
            <ChevronRight className="hidden size-4 text-slate-300 sm:block" aria-hidden="true" />
            <span className="truncate text-sm font-medium text-slate-800">{current?.label || "Workspace"}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden rounded-full border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-500 sm:inline">Beta</span>
            <Notifications />
          </div>
        </header>
        <main id="main-content" className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {trial.data && trial.data.status !== "active" && !admin && (
            <Alert tone="warning" className="mb-6" title="Trial restrictions apply">
              {trial.data.restrictions.filter((item) => /expired|Activate|account/i.test(item)).join(" ") ||
                "Your trial is not active. Contact an administrator."}{" "}
              <Link href="/usage" className="font-medium underline">View usage and trial</Link>
            </Alert>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
