"use client";

import { useRef, useState, type FormEvent } from "react";
import { Play } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { ApiError, patch, post } from "@/services/api";
import type { Project, Trial, Workflow } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { ErrorState } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { uniqueId } from "@/lib/utils";

export type ModuleKind = "requirements" | "architecture" | "products" | "bom" | "proposal";

const ACCEPTED = ["pdf", "docx", "xlsx", "csv", "txt"];

function projectName(text: string, file: File | null) {
  const source = text.trim() || file?.name.replace(/\.[^.]+$/, "") || "Customer RFP";
  return source.replace(/\s+/g, " ").slice(0, 80);
}

export function SectionStart({
  kind,
  projects,
  onStarted,
}: {
  kind: ModuleKind;
  projects: Project[];
  onStarted: (projectId: string) => void;
}) {
  const trial = useApi<Trial>("/trial/status");
  const [prompt, setPrompt] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const action = useAction();
  const startKey = useRef<string | null>(null);
  const analyzeKey = useRef<string | null>(null);

  const canSubmit = Boolean(prompt.trim() || file);

  async function createOrReuse(): Promise<Project> {
    const body = {
      name: projectName(prompt, file),
      domain: "infrastructure",
      description: prompt.trim().slice(0, 10000),
      requirements_text: prompt.trim(),
      currency: "SAR",
      idempotency_key: startKey.current || uniqueId(),
    };
    startKey.current = body.idempotency_key;
    try {
      return await post<Project>("/projects", body);
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== "projects_limit_reached") throw error;
      const existing = projects.find((project) => !project.archived_at);
      if (!existing) throw error;
      const combined = [existing.requirements_text.trim(), prompt.trim()].filter(Boolean).join("\n\n").slice(0, 50000);
      return patch<Project>(`/projects/${existing.id}`, {
        requirements_text: combined,
        domain: existing.domain || "infrastructure",
        ...(prompt.trim() ? { description: prompt.trim().slice(0, 10000) } : {}),
      });
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!prompt.trim() && !file) {
      action.setError(new Error("Paste the requirements or upload a document."));
      return;
    }
    if (file) {
      const extension = file.name.split(".").pop()?.toLowerCase() || "";
      if (!ACCEPTED.includes(extension)) {
        action.setError(new Error("Supported formats are PDF, DOCX, XLSX, CSV, and TXT."));
        return;
      }
    }
    const result = await action.run(async () => {
      const project = await createOrReuse();
      if (file) {
        const body = new FormData();
        body.append("file", file);
        await post(`/projects/${project.id}/documents`, body);
      }
      if (!analyzeKey.current) analyzeKey.current = uniqueId();
      await post<Workflow>(`/projects/${project.id}/analyze`, {
        mode: "analysis",
        idempotency_key: analyzeKey.current,
      });
      return project;
    }, "RFP analysis started.");
    if (result.ok) {
      startKey.current = null;
      analyzeKey.current = null;
      onStarted(result.data.id);
    }
  }

  if (kind !== "requirements") return null;

  return (
    <Panel title="Analyze an RFP" description="Paste the customer requirements or upload the RFP. Results appear on this page, then the same case continues to architecture, products, costs, and the proposal.">
      <form onSubmit={(event) => void submit(event)} className="space-y-4">
        <Field label="RFP requirements">
          <Textarea
            maxLength={50000}
            rows={6}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="Paste the requirements, constraints, and questions from the RFP."
          />
        </Field>
        <Field label="Document" hint="Optional when text is pasted. PDF, DOCX, XLSX, CSV, or TXT.">
          <Input
            type="file"
            accept=".pdf,.docx,.xlsx,.csv,.txt"
            onChange={(event) => setFile(event.target.files?.[0] || null)}
          />
        </Field>
        {trial.data && (
          <p className="text-xs text-slate-500">
            {trial.data.analyses.remaining} of {trial.data.analyses.limit} analyses remaining.
          </p>
        )}
        <ErrorState error={trial.error} retry={trial.reload} />
        <ErrorState error={action.error} />
        <div className="flex justify-end">
          <Button type="submit" loading={action.pending} disabled={!canSubmit}>
            <Play /> Analyze RFP
          </Button>
        </div>
      </form>
    </Panel>
  );
}
