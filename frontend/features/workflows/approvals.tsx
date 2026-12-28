"use client";

import { useState } from "react";
import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { post } from "@/services/api";
import type { Approval, ApprovalDetail, Items } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/form";
import { Alert, EmptyState, StatusBadge } from "@/components/ui/feedback";
import { ErrorState, Resource } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { DataView, Disclosure } from "@/components/shared/data-view";
import { formatDate, projectUrl } from "@/lib/utils";

const reviewTabs: Record<string, string> = {
  requirements: "requirements",
  architecture: "architecture",
  products: "products",
  commercial: "bom",
  final_proposal: "proposal",
};

function ApprovalDialog({ approvalId, onClose }: { approvalId: string; onClose: () => void }) {
  const query = useApi<ApprovalDetail>(`/approvals/${approvalId}`);
  const [comment, setComment] = useState("");
  const action = useAction();

  async function decide(status: "approved" | "rejected" | "requires_changes") {
    if (status !== "approved" && !comment.trim()) {
      action.setError(new Error("Enter a comment explaining the rejection or the changes required."));
      return;
    }
    const result = await action.run(
      () => post(`/approvals/${approvalId}`, { status, comment: comment.trim() }),
      status === "approved" ? "Review approved." : "Review decision saved.",
    );
    if (result.ok) onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !action.pending) onClose(); }} title={query.data?.title || "Review request"} description={query.data?.description || "Review the details and decision history."} className="max-w-3xl">
      <Resource query={query}>
        {(approval) => (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <StatusBadge status={approval.status} />
              <Link className="text-sm font-medium text-indigo-600 hover:underline" href={projectUrl(approval.project_id, reviewTabs[approval.kind] || "overview")} onClick={onClose}>
                Open related project deliverable
              </Link>
            </div>
            <DataView value={approval.data} />
            {approval.history.length > 0 && (
              <div className="border-t border-slate-100 pt-4">
                <h3 className="mb-3 text-sm font-semibold">Decision history</h3>
                <ol className="space-y-3">
                  {approval.history.map((entry) => (
                    <li key={entry.id} className="text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={entry.status} />
                        <span className="text-xs text-slate-500">{formatDate(entry.created_at, true)}</span>
                      </div>
                      {entry.comment && <p className="mt-1 whitespace-pre-wrap text-slate-600">{entry.comment}</p>}
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {approval.status === "pending_review" && (
              <div className="space-y-4 border-t border-slate-100 pt-4">
                <Field label="Review comment" hint="Required when rejecting or requesting changes.">
                  <Textarea value={comment} maxLength={4000} onChange={(e) => setComment(e.target.value)} />
                </Field>
                <Alert>
                  Approving continues the workflow. It does not send a proposal or contact any external party.
                  {approval.kind !== "final_proposal" && " To change the underlying content, request changes, edit the project, and start a new workflow."}
                </Alert>
                <ErrorState error={action.error} />
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="outline" disabled={action.pending} onClick={() => void decide("rejected")}>Reject</Button>
                  <Button variant="outline" disabled={action.pending} onClick={() => void decide("requires_changes")}>Request changes</Button>
                  <Button loading={action.pending} onClick={() => void decide("approved")}>Approve</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Resource>
    </Dialog>
  );
}

export function ApprovalsPanel({
  projectId,
  pendingOnly = false,
  hideWhenEmpty = false,
}: {
  projectId?: string;
  pendingOnly?: boolean;
  hideWhenEmpty?: boolean;
}) {
  const query = useApi<Items<Approval>>(`/approvals${projectId ? `?project_id=${encodeURIComponent(projectId)}` : ""}`, 15000);
  const [selected, setSelected] = useState<string | null>(null);

  if (hideWhenEmpty && query.data && !query.data.items.some((item) => item.status === "pending_review")) return null;

  const row = (approval: Approval) => (
    <li key={approval.id} className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium text-slate-900">{approval.title}</p>
          <StatusBadge status={approval.status} />
        </div>
        <p className="mt-1 text-sm text-slate-500">{approval.description}</p>
        <p className="mt-1 text-xs text-slate-400">
          {!projectId && approval.project_name ? `${approval.project_name} · ` : ""}
          {formatDate(approval.created_at, true)}
        </p>
      </div>
      <Button size="sm" variant={approval.status === "pending_review" ? "default" : "outline"} onClick={() => setSelected(approval.id)}>
        {approval.status === "pending_review" ? "Review" : "View history"}
      </Button>
    </li>
  );

  return (
    <>
      <Resource query={query}>
        {(data) => {
          const pending = data.items.filter((item) => item.status === "pending_review");
          const history = data.items.filter((item) => item.status !== "pending_review");
          return (
            <Panel title={`Reviews (${pending.length} pending)`} contentClassName="p-0">
              {pending.length > 0 ? (
                <ul className="divide-y divide-slate-100">{pending.map(row)}</ul>
              ) : (
                <EmptyState icon={ClipboardCheck} title="No pending reviews" compact />
              )}
              {!pendingOnly && history.length > 0 && (
                <div className="border-t border-slate-100 p-4">
                  <Disclosure title={`Review history (${history.length})`}>
                    <ul className="-m-4 divide-y divide-slate-100">{history.map(row)}</ul>
                  </Disclosure>
                </div>
              )}
            </Panel>
          );
        }}
      </Resource>
      {selected && <ApprovalDialog approvalId={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
