"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { useSession } from "@/features/auth/session";
import type { DashboardData } from "@/types/deliverables";
import type { ProjectList } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/feedback";
import { PageHeader, Resource } from "@/components/shared/resource";
import { formatDate, projectUrl } from "@/lib/utils";

export function DashboardPage() {
  const { user } = useSession();
  const dashboard = useApi<DashboardData>("/dashboard", 15000);
  const projects = useApi<ProjectList>("/projects?limit=100");

  return (
    <>
      <PageHeader
        eyebrow="Projects"
        title={`Welcome, ${user.full_name.split(/\s+/)[0]}`}
        description="Create a project, then work through its stages inside that project."
        actions={<Button asChild><Link href="/new-solution"><Plus /> New Project</Link></Button>}
      />
      <Resource query={dashboard}>
        {(data) => {
          const items = projects.data?.items.filter((project) => !project.archived_at) || data.recent_projects;
          const active = items.filter((project) => project.status !== "completed");
          const completed = items.filter((project) => project.status === "completed");
          return (
            <div className="space-y-6">
              <Panel title="My Projects" description="Each project stays separate and can continue on its own.">
                <ProjectList items={items} empty="No projects yet. Create a new project to start." />
              </Panel>
              <div className="grid gap-6 lg:grid-cols-2">
                <Panel title="Active" description="Projects that are still in progress.">
                  <ProjectList items={active} empty="No active projects." />
                </Panel>
                <Panel title="Completed" description="Completed projects and their saved proposals stay available for review.">
                  <ProjectList items={completed} empty="No completed projects yet." />
                </Panel>
              </div>
              <Panel title="Recent Activity">
                {data.recent_activity.length ? (
                  <ul className="divide-y divide-slate-100">
                    {data.recent_activity.map((item) => (
                      <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                        <p className="text-sm text-slate-800">{item.message}</p>
                        <p className="mt-1 text-xs text-slate-500">{formatDate(item.created_at, true)}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-500">No recent activity.</p>
                )}
              </Panel>
            </div>
          );
        }}
      </Resource>
    </>
  );
}

function ProjectList({ items, empty }: { items: { id: string; name: string; customer_name: string; status: string; updated_at: string }[]; empty: string }) {
  if (!items.length) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <ul className="divide-y divide-slate-100">
      {items.map((project) => (
        <li key={project.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
          <div>
            <Link href={projectUrl(project.id, "requirements")} className="font-medium text-slate-900 hover:text-indigo-600">{project.name}</Link>
            <p className="mt-1 text-xs text-slate-500">{project.customer_name || "Customer not set"} · {formatDate(project.updated_at, true)}</p>
          </div>
          <StatusBadge status={project.status} />
        </li>
      ))}
    </ul>
  );
}
