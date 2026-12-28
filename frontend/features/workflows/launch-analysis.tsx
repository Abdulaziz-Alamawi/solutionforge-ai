"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { post } from "@/services/api";
import type { DocumentList, Estimate, Items, Agent, Project, Trial, Workflow, WorkflowMode } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/feedback";
import { ErrorState, Resource } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { formatMoney, formatNumber, humanize, uniqueId } from "@/lib/utils";

export function QuotaMeter({ label, used, limit, remaining, currency = false }: { label: string; used: number; limit: number; remaining: number; currency?: boolean }) {
  const format = (value: number) => currency ? formatMoney(value, "USD", true) : formatNumber(value);
  const percent = limit > 0 ? Math.min(100, (used / limit) * 100) : 100;
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3 text-sm">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="text-slate-500 tabular-nums">{format(used)} / {format(limit)}</span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
        className="h-2 overflow-hidden rounded-full bg-slate-100"
      >
        <div className={percent >= 100 ? "h-full rounded-full bg-red-500" : percent >= 80 ? "h-full rounded-full bg-amber-500" : "h-full rounded-full bg-indigo-600"} style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-1.5 text-xs text-slate-500">{format(remaining)} remaining</p>
    </div>
  );
}

export function TrialQuotas({ trial }: { trial: Trial }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <QuotaMeter label="Projects" {...trial.projects} />
      <QuotaMeter label="RFP analyses" {...trial.analyses} />
      <QuotaMeter label="Estimated AI cost" {...trial.cost} currency />
      <QuotaMeter label="AI tokens" {...trial.tokens} />
    </div>
  );
}

export function EstimatePanel({ projectId }: { projectId: string }) {
  const estimate = useApi<Estimate>(`/projects/${projectId}/estimate`);
  return (
    <Resource query={estimate}>
      {(data) => <EstimateDetails estimate={data} />}
    </Resource>
  );
}

function EstimateDetails({ estimate }: { estimate: Estimate }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Estimated tokens", formatNumber(estimate.estimated_tokens)],
          ["Estimated cost", formatMoney(estimate.estimated_cost_usd, "USD", true)],
          ["Workflow cost limit", formatMoney(estimate.workflow_cost_limit_usd)],
          ["Maximum revisions", formatNumber(estimate.max_revisions)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg bg-slate-50 p-4">
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">{value}</p>
          </div>
        ))}
      </div>
      <div>
        <p className="mb-2 text-sm font-medium text-slate-700">Agents included in the full-solution estimate</p>
        <div className="flex flex-wrap gap-1.5">
          {estimate.estimated_agents.map((agent) => <Badge key={agent}>{humanize(agent)}</Badge>)}
        </div>
      </div>
      <p className="text-xs leading-relaxed text-slate-500">{estimate.note} Estimated costs differ from actual AI provider billing.</p>
      {!estimate.ai_configured && (
        <Alert tone="warning" title="AI provider is not configured">
          The administrator must configure the OpenAI API key on the server before AI analysis can start. Your project remains saved.
        </Alert>
      )}
      {estimate.estimated_cost_usd > estimate.workflow_cost_limit_usd && (
        <Alert tone="warning">The estimated full-solution cost exceeds the workflow cost limit. The workflow may stop when it reaches that limit.</Alert>
      )}
    </div>
  );
}

export function ModeSelector({ mode, onChange }: { mode: WorkflowMode; onChange: (mode: WorkflowMode) => void }) {
  return (
    <fieldset>
      <legend className="mb-3 text-sm font-medium text-slate-800">Workflow scope</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {([
          { value: "full", title: "Complete solution", description: "Analyze requirements, design the solution, estimate costs, plan implementation, and prepare a reviewed proposal." },
          { value: "analysis", title: "Requirements analysis only", description: "Extract and classify requirements, identify gaps, and analyze business needs." },
        ] as const).map((option) => (
          <label key={option.value} className={`cursor-pointer rounded-xl border p-4 transition-colors ${mode === option.value ? "border-indigo-500 bg-indigo-50/60 ring-1 ring-indigo-500" : "border-slate-200 hover:border-slate-300"}`}>
            <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <input type="radio" name="workflow-mode" value={option.value} checked={mode === option.value} onChange={() => onChange(option.value)} className="accent-indigo-600" />
              {option.title}
            </span>
            <span className="mt-2 block text-xs leading-relaxed text-slate-500">{option.description}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function LaunchAnalysis({
  project,
  initialMode = "full",
  onStarted,
  showEstimate = true,
}: {
  project: Project;
  initialMode?: WorkflowMode;
  onStarted?: (workflow: Workflow) => void;
  showEstimate?: boolean;
}) {
  const [mode, setMode] = useState<WorkflowMode>(initialMode);
  const estimate = useApi<Estimate>(`/projects/${project.id}/estimate`);
  const trial = useApi<Trial>("/trial/status");
  const documents = useApi<DocumentList>(`/projects/${project.id}/documents`);
  const workflows = useApi<Items<Workflow>>(`/projects/${project.id}/workflows`);
  const action = useAction();
  const keys = useRef<Partial<Record<WorkflowMode, string>>>({});

  const [previousMode, setPreviousMode] = useState(initialMode);
  if (previousMode !== initialMode) {
    setPreviousMode(initialMode);
    setMode(initialMode);
  }

  const docs = documents.data?.items || [];
  const active = workflows.data?.items.some((workflow) => ["queued", "running", "awaiting_approval"].includes(workflow.status));
  const failedDocs = docs.filter((doc) => doc.status === "failed");
  const readable = docs.some((doc) => ["extracted", "partial"].includes(doc.status));
  const blockers: string[] = [];
  if (project.archived_at) blockers.push("Restore this archived project before starting an analysis.");
  if (active) blockers.push("A workflow is already active for this project.");
  if (documents.data && !readable && !project.requirements_text.trim()) blockers.push("Upload a readable document or enter project requirements.");
  if (failedDocs.length) blockers.push(`Remove or reprocess documents that failed extraction: ${failedDocs.map((doc) => doc.filename).join(", ")}.`);
  if (trial.data) blockers.push(...trial.data.restrictions.filter((restriction) => !/projects included/.test(restriction)));
  if (estimate.data && !estimate.data.ai_configured) blockers.push("The AI provider is not configured.");

  const ready = estimate.data && trial.data && documents.data && workflows.data;

  async function start() {
    const key = keys.current[mode] || uniqueId();
    keys.current[mode] = key;
    const result = await action.run(
      () => post<Workflow>(`/projects/${project.id}/analyze`, { mode, idempotency_key: key }),
      "AI workflow started.",
    );
    if (result.ok) {
      delete keys.current[mode];
      onStarted?.(result.data);
    }
  }

  return (
    <div className="space-y-5">
      {showEstimate && (
        <Panel title="Estimated usage">
          <Resource query={estimate}>{(data) => <EstimateDetails estimate={data} />}</Resource>
        </Panel>
      )}
      <Panel title="Start AI analysis" description="Each new workflow uses one RFP analysis from your allowance.">
        <div className="space-y-5">
          {initialMode !== "analysis" && <ModeSelector mode={mode} onChange={setMode} />}
          {workflows.data && workflows.data.items.length > 0 && (
            <Alert tone="warning">Starting a new workflow may replace existing project deliverables. Previous failed or interrupted workflows will no longer be resumable.</Alert>
          )}
          {blockers.length > 0 && (
            <Alert tone="warning" title="Resolve these items before starting">
              <ul className="mt-1 list-disc space-y-1 pl-4">
                {blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}
              </ul>
              <Link href="/usage" className="mt-2 inline-block font-medium underline">View usage and limits</Link>
            </Alert>
          )}
          <ErrorState error={trial.error} retry={trial.reload} />
          <ErrorState error={documents.error} retry={documents.reload} />
          <ErrorState error={workflows.error} retry={workflows.reload} />
          {!showEstimate && <ErrorState error={estimate.error} retry={estimate.reload} />}
          <ErrorState error={action.error} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              {trial.data ? `${trial.data.analyses.remaining} of ${trial.data.analyses.limit} analyses remaining.` : "Loading allowance…"}
            </p>
            <Button onClick={() => void start()} loading={action.pending} disabled={!ready || blockers.length > 0}>
              <Play /> Start {mode === "full" ? "complete solution" : "requirements analysis"}
            </Button>
          </div>
        </div>
      </Panel>
    </div>
  );
}

export type AgentList = Items<Agent>;
