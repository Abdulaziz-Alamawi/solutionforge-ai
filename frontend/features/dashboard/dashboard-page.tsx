"use client";

import Link from "next/link";
import { ArrowRight, FileSearch, FileText, ListChecks, Network, Search } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { useSession } from "@/features/auth/session";
import type { DashboardData } from "@/types/deliverables";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/feedback";
import { PageHeader, Resource } from "@/components/shared/resource";
import { ApprovalsPanel } from "@/features/workflows/approvals";

const stages = [
  {
    href: "/rfp-analysis",
    title: "Analyze an RFP",
    description: "Upload or paste one customer RFP. This starts the case.",
    icon: FileSearch,
  },
  {
    href: "/solution-architect",
    title: "Review architecture",
    description: "Continue from the analyzed requirements into the solution design.",
    icon: Network,
  },
  {
    href: "/product-research",
    title: "Review products",
    description: "See product recommendations for the same RFP case.",
    icon: Search,
  },
  {
    href: "/bom",
    title: "Review costs",
    description: "Check the bill of materials for the same case.",
    icon: ListChecks,
  },
  {
    href: "/proposals",
    title: "Review and send the proposal",
    description: "Download the proposal, or send it when email is set up.",
    icon: FileText,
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
        description="Upload one customer RFP. Then continue the same case through architecture, products, costs, the proposal, and send."
      />
      <div className="space-y-6">
        <Panel title="Start with the customer RFP" description="Paste or upload the RFP. Later stages use that same analysis.">
          <Button asChild>
            <Link href="/rfp-analysis">
              Analyze an RFP <ArrowRight />
            </Link>
          </Button>
        </Panel>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {stages.map((stage) => (
            <Link key={stage.href} href={stage.href} className="block">
              <Panel className="h-full transition-colors hover:border-indigo-200 hover:bg-indigo-50/40">
                <div className="flex items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                    <stage.icon className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-slate-950">{stage.title}</h2>
                    <p className="mt-1 text-sm leading-relaxed text-slate-500">{stage.description}</p>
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
                description="Each new RFP analysis uses one analysis from this allowance. Continuing the same case does not use another analysis."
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
