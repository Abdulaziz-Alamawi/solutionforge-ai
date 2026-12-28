"use client";

import { useState } from "react";
import { Bot, RotateCcw, Square } from "lucide-react";
import { useProject } from "@/features/projects/project-context";
import { useApi } from "@/hooks/use-api";
import { post } from "@/services/api";
import type { Execution, Items, WorkflowDetail, WorkflowMode } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/form";
import { Alert, EmptyState, Progress, StatusBadge } from "@/components/ui/feedback";
import { ErrorState, Resource } from "@/components/shared/resource";
import { ConfirmButton, useAction } from "@/components/shared/actions";
import { BulletList, DataView, Disclosure } from "@/components/shared/data-view";
import { ApprovalsPanel } from "./approvals";
import { ExecutionTable } from "./executions";
import { LaunchAnalysis } from "./launch-analysis";
import { formatDate, formatDuration, humanize } from "@/lib/utils";
import { aiErrorMessage, workflowErrorTitle } from "@/lib/ai-errors";

export function AnalysisTab({ initialMode = "full" }: { initialMode?: WorkflowMode }) {
  const { project, workflows } = useProject();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showLaunch, setShowLaunch] = useState(false);
  const selected = workflows.find((workflow) => workflow.id === selectedId) || workflows[0];
  const active = workflows.some((workflow) => ["queued", "running", "awaiting_approval"].includes(workflow.status));
  const polling = workflows.some((workflow) => ["queued", "running"].includes(workflow.status));
  const detail = useApi<WorkflowDetail>(selected ? `/workflows/${selected.id}` : null, polling ? 5000 : 0);
  const executions = useApi<Items<Execution>>(`/projects/${project.id}/agents/activity`, polling ? 5000 : 0);
  const action = useAction();

  return (
    <div className="space-y-5">
      <ErrorState error={action.error} />
      {selected ? (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Field label="Workflow run" className="w-full sm:w-96">
              <Select value={selected.id} onChange={(e) => setSelectedId(e.target.value)}>
                {workflows.map((workflow) => (
                  <option key={workflow.id} value={workflow.id}>
                    {formatDate(workflow.created_at, true)} — {workflow.mode === "full" ? "Complete solution" : "Requirements analysis"} — {humanize(workflow.status)}
                  </option>
                ))}
              </Select>
            </Field>
            {!active && !project.archived_at && (
              <Button variant={showLaunch ? "outline" : "default"} onClick={() => setShowLaunch(!showLaunch)}>
                <Bot /> {showLaunch ? "Hide new workflow" : "New workflow"}
              </Button>
            )}
          </div>
          {showLaunch && !active && (
            <LaunchAnalysis project={project} initialMode={initialMode} onStarted={(workflow) => { setSelectedId(workflow.id); setShowLaunch(false); }} />
          )}
          <Panel
            title={selected.mode === "full" ? "Complete solution workflow" : "Requirements analysis workflow"}
            action={<StatusBadge status={selected.status} />}
          >
            <div className="space-y-5">
              <div>
                <div className="mb-2 flex justify-between gap-3 text-sm">
                  <span className="font-medium">{humanize(selected.stage)}</span>
                  <span className="text-slate-500">{selected.progress}%</span>
                </div>
                <Progress value={selected.progress} label="Workflow progress" />
              </div>
              <dl className="grid grid-cols-2 gap-4 text-sm lg:grid-cols-4">
                {[
                  ["Started", formatDate(selected.started_at || selected.created_at, true)],
                  ["Completed", formatDate(selected.completed_at, true)],
                  ["Elapsed time", formatDuration(selected.elapsed_seconds)],
                  ["Agent executions", String(selected.execution_count)],
                ].map(([label, value]) => (
                  <div key={label}><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 text-slate-800">{value}</dd></div>
                ))}
              </dl>
              {selected.error && (
                <Alert tone="danger" title={workflowErrorTitle(selected.error_code, selected.error)}>
                  {aiErrorMessage(selected.error)}
                </Alert>
              )}
              {detail.data?.validation_results?.notes && detail.data.validation_results.notes.length > 0 && (
                <Alert tone="warning" title="Missing required documents">
                  <ul className="mt-2 list-disc space-y-1 pl-5">
                    {detail.data.validation_results.notes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </Alert>
              )}
              {selected.cancel_requested && selected.status === "running" && <Alert tone="warning">Cancellation requested. The workflow will stop at its next checkpoint.</Alert>}
              {!project.archived_at && (
                <div className="flex flex-wrap gap-2 empty:hidden">
                  {["failed", "interrupted"].includes(selected.status) &&
                    !["validation_failed", "approval_rejected", "approval_requires_changes"].includes(selected.error_code || "") && (
                      <Button
                        variant="outline"
                        loading={action.pending}
                        disabled={active}
                        onClick={() => void action.run(() => post(`/workflows/${selected.id}/resume`), "Workflow resumed.")}
                      >
                        <RotateCcw /> Resume workflow
                      </Button>
                    )}
                  {["queued", "running", "awaiting_approval", "interrupted"].includes(selected.status) && (
                    <ConfirmButton
                      variant="outline"
                      title="Cancel workflow?"
                      description="Stop this workflow? Completed intermediate results will remain available. The analysis allowance already used will not be refunded."
                      confirmLabel="Cancel workflow"
                      destructive
                      disabled={selected.cancel_requested}
                      onConfirm={() => post(`/workflows/${selected.id}/cancel`)}
                    >
                      <Square /> Cancel workflow
                    </ConfirmButton>
                  )}
                </div>
              )}
            </div>
          </Panel>
          <ApprovalsPanel projectId={project.id} />
          <Panel title="Agent executions" contentClassName="p-0">
            <Resource query={executions}>
              {(data) => <ExecutionTable executions={data.items.filter((execution) => execution.workflow_id === selected.id)} />}
            </Resource>
          </Panel>
          <Resource query={detail}>
            {(workflow) => (
              <>
                <Panel title="Selected specialist agents" description="The orchestrator's recorded reasons for selecting each specialist.">
                  {workflow.selected_agents.length ? (
                    <div className="grid gap-3 md:grid-cols-2">
                      {workflow.selected_agents.map((agent) => (
                        <div key={agent.agent} className="rounded-lg border border-slate-200 p-4">
                          <h3 className="text-sm font-semibold">{humanize(agent.agent)}</h3>
                          <p className="mt-2 text-sm leading-relaxed text-slate-600">{agent.task}</p>
                          <p className="mt-2 text-xs leading-relaxed text-slate-500">Selection reason: {agent.reason}</p>
                        </div>
                      ))}
                    </div>
                  ) : <p className="text-sm text-slate-500">No specialist selection has been recorded for this workflow.</p>}
                </Panel>
                <Panel title="Agent results" description="AI-generated analysis. Review findings against the original source documents.">
                  <div className="space-y-3">
                    {Object.keys(workflow.agent_results).length ? Object.entries(workflow.agent_results).map(([agent, result]) => (
                      <Disclosure key={agent} title={humanize(agent)}><DataView value={result} /></Disclosure>
                    )) : <p className="text-sm text-slate-500">Results will appear as agents complete their tasks.</p>}
                  </div>
                </Panel>
                {workflow.research_limitations.length > 0 && (
                  <Alert tone="warning" title="Research limitations"><BulletList items={workflow.research_limitations} /></Alert>
                )}
                {workflow.revision_history.length > 0 && (
                  <Disclosure title={`Revision history (${workflow.revision_history.length})`}>
                    <DataView value={workflow.revision_history} />
                  </Disclosure>
                )}
              </>
            )}
          </Resource>
        </>
      ) : (
        <>
          <Panel>
            <EmptyState icon={Bot} title="Ready for AI analysis" description="Review the estimated usage below, then choose whether to analyze requirements only or engineer a complete solution." compact />
          </Panel>
          <LaunchAnalysis project={project} initialMode={initialMode} />
        </>
      )}
    </div>
  );
}
