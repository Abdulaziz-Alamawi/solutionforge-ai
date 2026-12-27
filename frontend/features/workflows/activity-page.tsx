"use client";

import { useState } from "react";
import { AlertCircle, Bot, CheckCircle2, RefreshCw } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import type { Agent, Execution, Items } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Badge, EmptyState } from "@/components/ui/feedback";
import { PageHeader, Resource, StatCard } from "@/components/shared/resource";
import { DataView, Disclosure } from "@/components/shared/data-view";
import { ExecutionTable } from "./executions";
import { humanize } from "@/lib/utils";

export function ActivityPage() {
  const query = useApi<Items<Execution>>("/activity/agents", 5000);
  const agents = useApi<Items<Agent>>("/agents");
  const [status, setStatus] = useState("");
  const [project, setProject] = useState("");
  const [search, setSearch] = useState("");

  return (
    <>
      <PageHeader
        title="Agent Activity"
        description="Monitor specialist agent executions across your projects. This page refreshes automatically."
        actions={<Button variant="outline" onClick={() => void query.reload()}><RefreshCw /> Refresh</Button>}
      />
      <div className="space-y-6">
        <Resource query={query}>
          {(data) => {
            const projects = Array.from(new Map(data.items.map((item) => [item.project_id, item.project_name || "Project"])).entries());
            const term = search.toLowerCase().trim();
            const filtered = data.items.filter((item) =>
              (!status || item.status === status) &&
              (!project || item.project_id === project) &&
              (!term || `${item.agent_name || item.agent} ${item.task}`.toLowerCase().includes(term)),
            );
            const active = data.items.filter((item) => ["running", "queued"].includes(item.status));
            return (
              <>
                <div className="grid gap-4 sm:grid-cols-3">
                  <StatCard label="Active agents" value={active.length} icon={Bot} />
                  <StatCard label="Completed executions" value={data.items.filter((item) => item.status === "completed").length} icon={CheckCircle2} detail="Among the latest 200 executions" />
                  <StatCard label="Failed executions" value={data.items.filter((item) => item.status === "failed").length} icon={AlertCircle} detail="Among the latest 200 executions" />
                </div>
                {active.length > 0 && (
                  <Panel title="Active agents" contentClassName="p-0"><ExecutionTable executions={active} /></Panel>
                )}
                <Panel title="Execution history" contentClassName="p-0">
                  <div className="grid gap-3 p-4 md:grid-cols-3">
                    <Input aria-label="Search agent executions" placeholder="Search agents or tasks" value={search} onChange={(e) => setSearch(e.target.value)} />
                    <Select aria-label="Filter by project" value={project} onChange={(e) => setProject(e.target.value)}>
                      <option value="">All projects</option>
                      {projects.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                    </Select>
                    <Select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
                      <option value="">All statuses</option>
                      {Array.from(new Set(data.items.map((item) => item.status))).map((value) => <option key={value} value={value}>{humanize(value)}</option>)}
                    </Select>
                  </div>
                  <ExecutionTable executions={filtered} />
                </Panel>
              </>
            );
          }}
        </Resource>

        <Panel title="Available agents" description="Specialists and core agents available to the workflow orchestrator.">
          <Resource query={agents}>
            {(data) => data.items.length ? (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {data.items.map((agent) => (
                  <article key={agent.key} className="rounded-lg border border-slate-200 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold">{agent.name}</h3>
                      <Badge tone={agent.enabled ? "success" : "neutral"}>{agent.enabled ? "Enabled" : "Disabled"}</Badge>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">{agent.responsibility}</p>
                    <div className="mt-3">
                      <Disclosure title="Capabilities">
                        <div className="space-y-3 text-sm">
                          <p><span className="font-medium">Stage:</span> {humanize(agent.stage)}</p>
                          <div>
                            <p className="mb-1 font-medium">Tools</p>
                            <div className="flex flex-wrap gap-1">
                              {agent.tools.length ? agent.tools.map((tool) => <Badge key={tool}>{humanize(tool)}</Badge>) : <span className="text-slate-500">None</span>}
                            </div>
                          </div>
                          <div><p className="mb-1 font-medium">Success criteria</p><DataView value={agent.success_criteria} /></div>
                        </div>
                      </Disclosure>
                    </div>
                  </article>
                ))}
              </div>
            ) : <EmptyState icon={Bot} title="No agents available" compact />}
          </Resource>
        </Panel>
      </div>
    </>
  );
}
