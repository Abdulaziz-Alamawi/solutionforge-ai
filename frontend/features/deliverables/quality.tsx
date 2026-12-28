"use client";

import { useState } from "react";
import { CheckCircle2, History, ShieldCheck, XCircle } from "lucide-react";
import Link from "next/link";
import { useProject } from "@/features/projects/project-context";
import { useApi } from "@/hooks/use-api";
import type { Activity, Items, WorkflowDetail } from "@/types/api";
import type { Evaluation } from "@/types/deliverables";
import { Panel } from "@/components/ui/card";
import { Select } from "@/components/ui/form";
import { Alert, Badge, EmptyState, Progress, StatusBadge } from "@/components/ui/feedback";
import { Resource } from "@/components/shared/resource";
import { BulletList, DataView, Disclosure } from "@/components/shared/data-view";
import { ApprovalsPanel } from "@/features/workflows/approvals";
import { formatDate, formatNumber, humanize, projectUrl } from "@/lib/utils";

export function QualityTab() {
  const { project, workflows } = useProject();
  const query = useApi<Items<Evaluation>>(`/projects/${project.id}/evaluations`);
  const latest = workflows[0];
  const workflow = useApi<WorkflowDetail>(latest ? `/workflows/${latest.id}` : null);
  const [filter, setFilter] = useState("all");

  return (
    <div className="space-y-5">
      <Alert title="Quality notes">
        These notes are for review before final approval. Missing prices, unverified products, and open questions are not presented as facts.
      </Alert>
      <ApprovalsPanel projectId={project.id} />
      {latest && (
        <Resource query={workflow}>
          {(data) => (
            <Panel title="Final validation" description="Validation results for the latest workflow.">
              {data.validation_results ? (
                <div className="space-y-4">
                  <Alert tone={data.validation_results.passed ? (data.validation_results.notes?.length ? "warning" : "success") : "danger"} title={data.validation_results.passed ? (data.validation_results.notes?.length ? "Validation passed with notes" : "Validation passed") : "Validation failed"}>
                    Minimum quality score: {data.validation_results.threshold}.
                  </Alert>
                  {data.validation_results.notes && data.validation_results.notes.length > 0 && (
                    <Alert tone="warning" title="Missing required documents">
                      <ul className="mt-2 list-disc space-y-1 pl-5">
                        {data.validation_results.notes.map((note) => (
                          <li key={note}>{note}</li>
                        ))}
                      </ul>
                    </Alert>
                  )}
                  <ul className="divide-y divide-slate-100">
                    {data.validation_results.checks.map((check, index) => (
                      <li key={index} className="flex gap-3 py-3">
                        {check.passed ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-label="Passed" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-red-600" aria-label="Failed" />}
                        <div>
                          <p className="text-sm font-medium text-slate-800">{humanize(check.name)}</p>
                          <p className="mt-0.5 text-sm text-slate-600">{check.message}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : <p className="text-sm text-slate-500">The latest workflow has no final validation results.</p>}
            </Panel>
          )}
        </Resource>
      )}

      <Resource query={query}>
        {(data) => {
          const filtered = data.items.filter((item) => filter === "all" || (filter === "failed" ? !item.passed : item.kind === filter));
          return (
            <Panel
              title={`Evaluation history (${data.items.length})`}
              description="Independent quality reviews and deterministic validation checks, newest first."
              action={
                <Select aria-label="Filter evaluations" value={filter} onChange={(e) => setFilter(e.target.value)} className="w-44">
                  <option value="all">All evaluations</option>
                  <option value="failed">Failed checks</option>
                  <option value="qa">Quality assurance</option>
                  <option value="validation">Final validation</option>
                </Select>
              }
            >
              {filtered.length ? (
                <div className="space-y-4">
                  {filtered.map((evaluation) => (
                    <article key={evaluation.id} className="rounded-lg border border-slate-200 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900">{humanize(evaluation.dimension)}</h3>
                          <p className="mt-1 text-xs text-slate-500">
                            {humanize(evaluation.kind)} · Revision {evaluation.revision} · {formatDate(evaluation.created_at, true)}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={evaluation.passed ? "passed" : "failed"} />
                          {evaluation.severity !== "none" && <StatusBadge status={evaluation.severity} label={`${humanize(evaluation.severity)} severity`} />}
                          <Badge>{formatNumber(Number(evaluation.score))}/100</Badge>
                        </div>
                      </div>
                      <Progress value={Number(evaluation.score)} label={`${humanize(evaluation.dimension)} score`} className="my-3" />
                      <div className="space-y-3">
                        {evaluation.findings?.length > 0 && (
                          <div><h4 className="mb-1 text-xs font-semibold text-slate-500">Findings</h4><BulletList items={evaluation.findings} /></div>
                        )}
                        {evaluation.recommended_correction && (
                          <div><h4 className="mb-1 text-xs font-semibold text-slate-500">Recommended correction</h4><p className="text-sm leading-relaxed text-slate-700">{evaluation.recommended_correction}</p></div>
                        )}
                        {evaluation.evidence?.length > 0 && (
                          <Disclosure title="Supporting evidence"><BulletList items={evaluation.evidence} /></Disclosure>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <EmptyState icon={ShieldCheck} title={data.items.length ? "No matching evaluations" : "No quality evaluations yet"} description="Quality reviews run after the proposal is generated." compact />
              )}
            </Panel>
          );
        }}
      </Resource>
    </div>
  );
}

export function ActivityList({ items, showProject = false }: { items: Activity[]; showProject?: boolean }) {
  if (!items.length) return <EmptyState icon={History} title="No activity recorded" compact />;
  return (
    <ol className="divide-y divide-slate-100">
      {items.map((item) => (
        <li key={item.id} className="flex gap-3 px-5 py-4">
          <span className="mt-1.5 size-2 shrink-0 rounded-full bg-indigo-400" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm leading-relaxed break-words text-slate-800">{item.message || humanize(item.action)}</p>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span>{formatDate(item.created_at, true)}</span>
              <span>{humanize(item.action)}</span>
              {showProject && item.project_id && <Link href={projectUrl(item.project_id, "activity")} className="text-indigo-600 hover:underline">Open project</Link>}
            </div>
            {item.details && Object.keys(item.details).length > 0 && (
              <Disclosure title="Details" className="mt-2"><DataView value={item.details} /></Disclosure>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function ProjectActivityTab() {
  const { project } = useProject();
  const query = useApi<Items<Activity>>(`/projects/${project.id}/activity`);
  return (
    <Resource query={query}>
      {(data) => (
        <Panel title="Activity history" description="Up to 200 most recent project events." contentClassName="p-0">
          <ActivityList items={data.items} />
        </Panel>
      )}
    </Resource>
  );
}
