"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2, ClipboardCheck, FileSearch, FileText, FolderKanban, FolderOpen, Plus } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { useSession } from "@/features/auth/session";
import type { DashboardData } from "@/types/deliverables";
import type { Domain, Items } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState, Progress, StatusBadge } from "@/components/ui/feedback";
import { PageHeader, Resource, StatCard } from "@/components/shared/resource";
import { ProjectTable } from "@/features/projects/projects-page";
import { ExecutionTable } from "@/features/workflows/executions";
import { ApprovalsPanel } from "@/features/workflows/approvals";
import { ActivityList } from "@/features/deliverables/quality";
import { TrialQuotas } from "@/features/workflows/launch-analysis";
import { formatDate, humanize, projectUrl, relativeTime } from "@/lib/utils";

export function DashboardPage() {
  const { user } = useSession();
  const query = useApi<DashboardData>("/dashboard", 15000);
  const domains = useApi<Items<Domain>>("/domains");

  return (
    <>
      <PageHeader
        eyebrow="Workspace overview"
        title={`Welcome, ${user.full_name.split(/\s+/)[0]}`}
        description="Track your projects, review AI deliverables, and monitor your trial allowance."
        actions={<Button asChild><Link href="/new-solution"><Plus /> New solution</Link></Button>}
      />
      <Resource query={query}>
        {(data) => (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              <StatCard label="Total projects" value={data.projects.total} icon={FolderKanban} detail={`${data.projects.archived} archived`} />
              <StatCard label="Active projects" value={data.projects.active} icon={FolderOpen} />
              <StatCard label="Completed projects" value={data.projects.completed} icon={CheckCircle2} />
              <StatCard label="Pending reviews" value={data.pending_reviews} icon={ClipboardCheck} />
            </div>

            <div className="grid gap-6 xl:grid-cols-3">
              <Panel
                className="xl:col-span-2"
                title="Recent projects"
                contentClassName="p-0"
                action={<Link href="/projects" className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:underline">View all <ArrowRight className="size-3.5" /></Link>}
              >
                {data.recent_projects.length ? (
                  <ProjectTable projects={data.recent_projects} domains={domains.data?.items || []} />
                ) : (
                  <EmptyState
                    icon={FolderKanban}
                    title="Start your first solution"
                    description="Create a project, upload an RFP or requirements document, and begin with AI analysis."
                    action={<Button asChild><Link href="/new-solution"><Plus /> Create a project</Link></Button>}
                  />
                )}
              </Panel>

              <Panel
                title="Trial allowance"
                action={<StatusBadge status={data.trial.status} />}
                description={data.trial.expires_at ? `${data.trial.status === "expired" ? "Expired" : "Expires"} ${formatDate(data.trial.expires_at)}` : "Your trial begins when your account is activated."}
              >
                <div className="mb-5 grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-indigo-50 p-3">
                    <FolderKanban className="mb-2 size-4 text-indigo-600" />
                    <p className="text-xl font-semibold text-indigo-950">{data.trial.projects.remaining}</p>
                    <p className="text-xs text-indigo-700">Projects remaining</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <FileSearch className="mb-2 size-4 text-slate-600" />
                    <p className="text-xl font-semibold text-slate-950">{data.trial.analyses.remaining}</p>
                    <p className="text-xs text-slate-600">Analyses remaining</p>
                  </div>
                </div>
                <Link href="/usage" className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:underline">View detailed usage <ArrowRight className="size-3.5" /></Link>
                {data.trial.restrictions.length > 0 && (
                  <ul className="mt-4 list-disc space-y-1 pl-4 text-xs leading-relaxed text-amber-800">
                    {data.trial.restrictions.map((restriction) => <li key={restriction}>{restriction}</li>)}
                  </ul>
                )}
              </Panel>
            </div>

            {data.pending_reviews > 0 && <ApprovalsPanel pendingOnly />}

            <div className="grid gap-6 xl:grid-cols-3">
              <Panel
                className="xl:col-span-2"
                title="Agent execution status"
                contentClassName="p-0"
                action={<Link href="/activity" className="text-sm font-medium text-indigo-600 hover:underline">View activity</Link>}
              >
                <ExecutionTable executions={data.agent_executions.slice(0, 6)} compact />
              </Panel>
              <Panel title="Recent deliverables" contentClassName="p-0">
                {data.recent_deliverables.length ? (
                  <ul className="divide-y divide-slate-100">
                    {data.recent_deliverables.map((proposal) => (
                      <li key={proposal.id}>
                        <Link href={projectUrl(proposal.project_id, "proposal")} className="flex gap-3 px-5 py-4 hover:bg-slate-50">
                          <FileText className="mt-0.5 size-4 shrink-0 text-indigo-600" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-slate-900">{proposal.title}</p>
                            <p className="mt-1 truncate text-xs text-slate-500">{proposal.project_name} · v{proposal.current_version}</p>
                            <div className="mt-2 flex items-center justify-between gap-2">
                              <StatusBadge status={proposal.status} />
                              <span className="text-xs text-slate-400">{relativeTime(proposal.updated_at)}</span>
                            </div>
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : <EmptyState icon={FileText} title="No deliverables yet" description="Generated proposals will appear here." compact />}
              </Panel>
            </div>

            <div className="grid gap-6 xl:grid-cols-2">
              <Panel title="Recent activity" contentClassName="p-0">
                <ActivityList items={data.recent_activity} showProject />
              </Panel>
              <div className="space-y-6">
                <Panel title="Recent workflows">
                  {data.workflows.length ? (
                    <ul className="space-y-4">
                      {data.workflows.slice(0, 5).map((workflow) => (
                        <li key={workflow.id}>
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <Link href={projectUrl(workflow.project_id, "analysis")} className="text-sm font-medium text-slate-800 hover:text-indigo-600">
                              {data.recent_projects.find((project) => project.id === workflow.project_id)?.name || (workflow.mode === "full" ? "Complete solution" : "Requirements analysis")}
                            </Link>
                            <StatusBadge status={workflow.status} />
                          </div>
                          <Progress value={workflow.progress} label="Workflow progress" />
                          <p className="mt-1 text-xs text-slate-500">{humanize(workflow.stage)} · {formatDate(workflow.created_at, true)}</p>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-sm text-slate-500">No workflows have been started.</p>}
                </Panel>
                <Panel title="Usage summary"><TrialQuotas trial={data.trial} /></Panel>
              </div>
            </div>
          </div>
        )}
      </Resource>
    </>
  );
}
