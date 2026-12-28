"use client";

import { useState, type FormEvent } from "react";
import { Download, Send } from "lucide-react";
import { useProject } from "@/features/projects/project-context";
import { useApi } from "@/hooks/use-api";
import { post } from "@/services/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Alert } from "@/components/ui/feedback";
import { ErrorState } from "@/components/shared/resource";
import { DownloadButton, useAction } from "@/components/shared/actions";

interface SendStatus {
  email_configured: boolean;
  proposal_ready: boolean;
  download_available: boolean;
}

interface SendResult {
  sent: boolean;
  email_configured: boolean;
  download_available: boolean;
  message: string;
}

export function ProposalSend() {
  const { project } = useProject();
  const status = useApi<SendStatus>(`/projects/${project.id}/proposals/send-status`);
  const [to, setTo] = useState("");
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<SendResult | null>(null);
  const action = useAction();
  const ready = Boolean(status.data?.proposal_ready);
  const emailReady = Boolean(status.data?.email_configured);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!to.trim()) {
      action.setError(new Error("Enter the customer email address."));
      return;
    }
    const response = await action.run(
      () => post<SendResult>(`/projects/${project.id}/proposals/send`, { to: to.trim(), message: message.trim() }),
    );
    if (response.ok) setResult(response.data);
  }

  if (!ready && !status.loading) return null;

  return (
    <Panel
      title="Send proposal"
      description="Download the proposal, or send it to the customer when email is set up."
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <DownloadButton path={`/projects/${project.id}/exports/pdf`} filename={`solutionforge-${project.id.slice(0, 8)}.pdf`}>
            <Download /> Download PDF
          </DownloadButton>
          <DownloadButton path={`/projects/${project.id}/exports/docx`} filename={`solutionforge-${project.id.slice(0, 8)}.docx`}>
            <Download /> Download DOCX
          </DownloadButton>
        </div>
        {status.data && !emailReady && (
          <Alert tone="warning" title="Email is not set up">
            Download the proposal and send it from your own email. The rest of this case stays available.
          </Alert>
        )}
        {result && (
          <Alert tone={result.sent ? "success" : "warning"} title={result.sent ? "Proposal sent" : "Email is not set up"}>
            {result.message}
          </Alert>
        )}
        <form onSubmit={(event) => void submit(event)} className="space-y-4">
          <Field label="Customer email">
            <Input
              type="email"
              required
              value={to}
              onChange={(event) => setTo(event.target.value)}
              placeholder="customer@example.com"
              disabled={!emailReady}
            />
          </Field>
          <Field label="Message" hint="Optional. The proposal PDF is attached when email is set up.">
            <Textarea
              rows={3}
              maxLength={4000}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              disabled={!emailReady}
            />
          </Field>
          <ErrorState error={status.error} retry={status.reload} />
          <ErrorState error={action.error} />
          <div className="flex justify-end">
            <Button type="submit" loading={action.pending} disabled={!emailReady || !ready}>
              <Send /> Send proposal
            </Button>
          </div>
        </form>
      </div>
    </Panel>
  );
}
