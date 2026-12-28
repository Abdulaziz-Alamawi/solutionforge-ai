"use client";

import { useRef, useState, type FormEvent } from "react";
import { Play } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { ApiError, patch, post } from "@/services/api";
import type { Domain, Items, Project, Trial, Workflow, WorkflowMode } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { ErrorState } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { CurrencyField, DomainSelect } from "./project-fields";
import { uniqueId } from "@/lib/utils";

export type ModuleKind = "requirements" | "architecture" | "products" | "bom" | "proposal";

const ACCEPTED = ["pdf", "docx", "xlsx", "csv", "txt"];

const starters: Record<
  ModuleKind,
  {
    title: string;
    description: string;
    promptLabel: string;
    promptPlaceholder: string;
    submitLabel: string;
    mode: WorkflowMode;
    allowFile: boolean;
    askCurrency: boolean;
    askDomain: boolean;
    requirePrompt: boolean;
  }
> = {
  requirements: {
    title: "Analyze an RFP",
    description: "Paste the customer requirements or upload the RFP. Analysis starts from that content.",
    promptLabel: "RFP requirements",
    promptPlaceholder: "Paste the requirements, constraints, and questions from the RFP.",
    submitLabel: "Analyze RFP",
    mode: "analysis",
    allowFile: true,
    askCurrency: false,
    askDomain: true,
    requirePrompt: false,
  },
  architecture: {
    title: "Design a solution",
    description: "Describe the solution the architect should design, including the environment, constraints, and expected outcome.",
    promptLabel: "Solution to design",
    promptPlaceholder: "Example: Design a highly available virtualization platform for 200 users with offsite backup.",
    submitLabel: "Design solution",
    mode: "full",
    allowFile: false,
    askCurrency: false,
    askDomain: true,
    requirePrompt: true,
  },
  products: {
    title: "Ask product research",
    description: "Ask a product or technology question. Research starts from that question.",
    promptLabel: "Product or technology question",
    promptPlaceholder: "Example: Which rack servers fit a 3-node virtualization cluster with 10 GbE?",
    submitLabel: "Research products",
    mode: "full",
    allowFile: false,
    askCurrency: false,
    askDomain: true,
    requirePrompt: true,
  },
  bom: {
    title: "Estimate a bill of materials",
    description: "Describe the items, quantities, or solution that needs a cost estimate.",
    promptLabel: "What should be estimated?",
    promptPlaceholder: "Example: 3 servers, shared storage, and 10 GbE switching for a small data center.",
    submitLabel: "Estimate costs",
    mode: "full",
    allowFile: false,
    askCurrency: true,
    askDomain: true,
    requirePrompt: true,
  },
  proposal: {
    title: "Draft a proposal",
    description: "Describe the solution the proposal should cover. The draft is generated from that brief.",
    promptLabel: "What should the proposal cover?",
    promptPlaceholder: "Example: A technical proposal for replacing the customer storage platform and adding backup.",
    submitLabel: "Draft proposal",
    mode: "full",
    allowFile: true,
    askCurrency: false,
    askDomain: true,
    requirePrompt: false,
  },
};

function projectName(kind: ModuleKind, text: string, file: File | null) {
  const source = text.trim() || file?.name.replace(/\.[^.]+$/, "") || starters[kind].title;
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
  const config = starters[kind];
  const domains = useApi<Items<Domain>>("/domains");
  const trial = useApi<Trial>("/trial/status");
  const [prompt, setPrompt] = useState("");
  const [domain, setDomain] = useState("infrastructure");
  const [currency, setCurrency] = useState("SAR");
  const [file, setFile] = useState<File | null>(null);
  const action = useAction();
  const startKey = useRef<string | null>(null);
  const analyzeKey = useRef<string | null>(null);

  const canSubmit = Boolean(prompt.trim() || file);

  async function createOrReuse(): Promise<Project> {
    const body = {
      name: projectName(kind, prompt, file),
      domain: domain || "infrastructure",
      description: prompt.trim().slice(0, 10000),
      requirements_text: prompt.trim(),
      currency: config.askCurrency ? currency : "SAR",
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
        domain: domain || existing.domain,
        ...(config.askCurrency ? { currency } : {}),
        ...(prompt.trim() ? { description: prompt.trim().slice(0, 10000) } : {}),
      });
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (config.requirePrompt && !prompt.trim()) {
      action.setError(new Error(`Enter ${config.promptLabel.toLowerCase()}.`));
      return;
    }
    if (!prompt.trim() && !file) {
      action.setError(new Error(config.allowFile ? "Paste the requirements or upload a document." : `Enter ${config.promptLabel.toLowerCase()}.`));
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
        mode: config.mode,
        idempotency_key: analyzeKey.current,
      });
      return project;
    }, "AI work started.");
    if (result.ok) {
      startKey.current = null;
      analyzeKey.current = null;
      onStarted(result.data.id);
    }
  }

  return (
    <Panel title={config.title} description={config.description}>
      <form onSubmit={(event) => void submit(event)} className="space-y-4">
        <Field label={config.promptLabel}>
          <Textarea
            required={config.requirePrompt}
            maxLength={50000}
            rows={6}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder={config.promptPlaceholder}
          />
        </Field>
        {config.allowFile && (
          <Field label="Document" hint="Optional when requirements are pasted. Supported formats: PDF, DOCX, XLSX, CSV, and TXT.">
            <Input
              type="file"
              accept=".pdf,.docx,.xlsx,.csv,.txt"
              onChange={(event) => setFile(event.target.files?.[0] || null)}
            />
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {config.askDomain && (
            <Field label="Technology domain" hint="Used to choose the specialist agents. Enterprise Infrastructure is the default.">
              <DomainSelect
                domains={domains.data?.items || [{ key: "infrastructure", name: "Enterprise Infrastructure", description: "", agents: [] }]}
                value={domain}
                onChange={setDomain}
              />
            </Field>
          )}
          {config.askCurrency && <CurrencyField value={currency} onChange={setCurrency} />}
        </div>
        {trial.data && (
          <p className="text-xs text-slate-500">
            {trial.data.analyses.remaining} of {trial.data.analyses.limit} analyses remaining.
          </p>
        )}
        <ErrorState error={domains.error} retry={domains.reload} />
        <ErrorState error={trial.error} retry={trial.reload} />
        <ErrorState error={action.error} />
        <div className="flex justify-end">
          <Button type="submit" loading={action.pending} disabled={!canSubmit}>
            <Play /> {config.submitLabel}
          </Button>
        </div>
      </form>
    </Panel>
  );
}
