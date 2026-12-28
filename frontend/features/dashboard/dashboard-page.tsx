"use client";

import Link from "next/link";
import { ArrowRight, BookOpen, FileSearch, FileText, ListChecks, Network, Search } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { useSession } from "@/features/auth/session";
import type { DashboardData } from "@/types/deliverables";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/feedback";
import { PageHeader, Resource } from "@/components/shared/resource";
import { ApprovalsPanel } from "@/features/workflows/approvals";

const actions = [
  {
    href: "/rfp-analysis",
    title: "Analyze an RFP",
    description: "Paste or upload the customer requirements and review the extracted results.",
    icon: FileSearch,
  },
  {
    href: "/solution-architect",
    title: "Design a solution",
    description: "Describe the environment and constraints, then review the architecture.",
    icon: Network,
  },
  {
    href: "/product-research",
    title: "Research products",
    description: "Ask one product or technology question and compare the recommendations.",
    icon: Search,
  },
  {
    href: "/bom",
    title: "Estimate costs",
    description: "Describe what needs pricing and review the bill of materials.",
    icon: ListChecks,
  },
  {
    href: "/proposals",
    title: "Draft a proposal",
    description: "Describe the proposal, then review and approve the draft.",
    icon: FileText,
  },
  {
    href: "/knowledge",
    title: "Search knowledge",
    description: "Ask a question against uploaded documents and technical references.",
    icon: BookOpen,
  },
];

export function DashboardPage() {
  const { user } = useSession();
  const query = useApi<DashboardData>("/dashboard", 15000);

  return (
    <>
      <PageHeader
        eyebrow="Start here"
        title={`Welcome, ${user.full_name.split(/\s+/)[0]}`}
        description="Choose one action. Each section starts with a single request and shows progress, results, and approval on the same page."
      />
      <div className="space-y-6">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {actions.map((action) => (
            <Link key={action.href} href={action.href} className="block">
              <Panel className="h-full transition-colors hover:border-indigo-200 hover:bg-indigo-50/40">
                <div className="flex items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                    <action.icon className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-slate-950">{action.title}</h2>
                    <p className="mt-1 text-sm leading-relaxed text-slate-500">{action.description}</p>
                    <p className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-indigo-600">
                      Open <ArrowRight className="size-3.5" />
                    </p>
                  </div>
                </div>
              </Panel>
            </Link>
          ))}
        </div>

        <Resource query={query}>
          {(data) => (
            <div className="space-y-6">
              {data.pending_reviews > 0 && <ApprovalsPanel pendingOnly />}
              <Panel
                title="Trial allowance"
                action={<StatusBadge status={data.trial.status} />}
                description="Each new analysis uses one analysis from this allowance."
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-slate-600">
                    {data.trial.analyses.remaining} of {data.trial.analyses.limit} analyses remaining.
                  </p>
                  <Button asChild variant="outline" size="sm">
                    <Link href="/usage">View usage</Link>
                  </Button>
                </div>
              </Panel>
            </div>
          )}
        </Resource>
      </div>
    </>
  );
}
