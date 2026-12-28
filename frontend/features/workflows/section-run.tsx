"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { useProject } from "@/features/projects/project-context";
import { refreshAll, useApi } from "@/hooks/use-api";
import { post } from "@/services/api";
import type { Approval, Items } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/form";
import { Alert, Progress, StatusBadge } from "@/components/ui/feedback";
import { ErrorState } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { aiErrorMessage, workflowErrorTitle } from "@/lib/ai-errors";
import { humanize } from "@/lib/utils";

const stageLabels: Record<string, string> = {
  initialization: "Starting",
  planning: "Planning the work",
  analysis: "Reading the requirements",
  requirements_review: "Requirements are ready for your review",
  specialists: "Checking technical details",
  research: "Researching products",
  architecture: "Designing the solution",
  architecture_review: "Architecture is ready for your review",
  cost_planning: "Estimating costs",
  commercial_review: "Costs are ready for your review",
  proposal: "Drafting the proposal",
  quality: "Checking quality",
  validation: "Validating the result",
  final_review: "Proposal is ready for your review",
};

function InlineApproval({ approval }: { approval: Approval }) {
  const [comment, setComment] = useState("");
  const action = useAction();

  async function decide(status: "approved" | "rejected" | "requires_changes") {
    if (status !== "approved" && !comment.trim()) {
      action.setError(new Error("Enter a comment explaining the rejection or the changes required."));
      return;
    }
    const result = await action.run(
      () => post(`/approvals/${approval.id}`, { status, comment: comment.trim() }),
      status === "approved" ? "Approved. The next stage does not start until you choose it." : "Review decision saved.",
    );
    if (result.ok) refreshAll();
  }

  return (
    <Panel title={approval.title} description={approval.description}>
      <div className="space-y-4">
        <Alert>
          Review the results below, then approve to continue. This does not send anything outside SolutionForge AI.
        </Alert>
        <Field label="Comment" hint="Required when rejecting or requesting changes.">
          <Textarea value={comment} maxLength={4000} onChange={(event) => setComment(event.target.value)} />
        </Field>
        <ErrorState error={action.error} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={action.pending} onClick={() => void decide("rejected")}>Reject</Button>
          <Button variant="outline" disabled={action.pending} onClick={() => void decide("requires_changes")}>Request changes</Button>
          <Button loading={action.pending} onClick={() => void decide("approved")}>Approve</Button>
        </div>
      </div>
    </Panel>
  );
}

export function SectionRun() {
  const { project, workflows } = useProject();
  const latest = workflows[0];
  const polling = Boolean(latest && ["queued", "running", "awaiting_approval"].includes(latest.status));
  const approvals = useApi<Items<Approval>>(`/approvals?project_id=${encodeURIComponent(project.id)}`, polling ? 4000 : 15000);
  const action = useAction();
  const pending = (approvals.data?.items || []).filter((item) => item.status === "pending_review");

  if (!latest) return null;

  const running = ["queued", "running"].includes(latest.status);
  const waiting = latest.status === "awaiting_approval";
  const failed = ["failed", "interrupted"].includes(latest.status);

  return (
    <div className="space-y-5">
      <Panel
        title={running ? "Working on this now" : waiting ? "Your review is needed" : failed ? "This run stopped" : "Latest result"}
        action={<StatusBadge status={latest.status} />}
      >
        <div className="space-y-4">
          <div>
            <div className="mb-2 flex justify-between gap-3 text-sm">
              <span className="font-medium">{stageLabels[latest.stage] || humanize(latest.stage)}</span>
              <span className="text-slate-500">{latest.progress}%</span>
            </div>
            <Progress value={latest.progress} label="Progress" />
          </div>
          {running && <p className="text-sm text-slate-500">Stay on this page. Progress and results update here automatically.</p>}
          {latest.error && (
            <Alert tone="danger" title={workflowErrorTitle(latest.error_code, latest.error)}>
              {aiErrorMessage(latest.error)}
            </Alert>
          )}
          {failed && !project.archived_at && !["validation_failed", "approval_rejected", "approval_requires_changes"].includes(latest.error_code || "") && (
            <Button
              variant="outline"
              loading={action.pending}
              onClick={() => void action.run(() => post(`/workflows/${latest.id}/resume`), "Work resumed.").then((result) => { if (result.ok) refreshAll(); })}
            >
              <RotateCcw /> Try again
            </Button>
          )}
          <ErrorState error={action.error} />
        </div>
      </Panel>
      {pending.map((approval) => <InlineApproval key={approval.id} approval={approval} />)}
    </div>
  );
}
