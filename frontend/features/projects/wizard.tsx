"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FileUp, Play } from "lucide-react";
import { useSession } from "@/features/auth/session";
import { refreshAll, useApi } from "@/hooks/use-api";
import { get, post } from "@/services/api";
import type { DocumentList, Project, Trial, Workflow } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState } from "@/components/ui/feedback";
import { Field, Input, Textarea } from "@/components/ui/form";
import { ErrorState, PageHeader, Resource } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { CurrencyField } from "./project-fields";
import { projectUrl, uniqueId } from "@/lib/utils";

const ACCEPTED = ["pdf", "docx", "xlsx", "csv", "txt"];

export function WizardPage() {
  const params = useSearchParams();
  const id = params.get("project");
  const existing = useApi<Project>(id ? `/projects/${encodeURIComponent(id)}` : null);
  const { user } = useSession();
  if (id) {
    return (
      <Resource query={existing}>
        {(project) => <ProjectStart key={project.id} initial={project} />}
      </Resource>
    );
  }
  return <ProjectStart currency={user.preferences?.default_currency || "SAR"} />;
}

function ProjectStart({ initial, currency = "SAR" }: { initial?: Project; currency?: string }) {
  const router = useRouter();
  const trial = useApi<Trial>("/trial/status");
  const action = useAction();
  const fileInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initial?.name || "");
  const [customer, setCustomer] = useState(initial?.customer_name || "");
  const [projectCurrency, setProjectCurrency] = useState(initial?.currency || currency);
  const [rfp, setRfp] = useState(initial?.requirements_text || "");
  const [file, setFile] = useState<File | null>(null);

  const blocked = !initial && trial.data && (trial.data.status !== "active" || trial.data.projects.remaining <= 0);
  const noAnalyses = trial.data ? trial.data.analyses.remaining <= 0 : false;

  async function begin(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      action.setError(new Error("Enter a project name."));
      return;
    }
    if (!rfp.trim() && !file && !initial?.requirements_text) {
      action.setError(new Error("Upload an RFP or paste the RFP text."));
      return;
    }
    if (file) {
      const extension = file.name.split(".").pop()?.toLowerCase() || "";
      if (!ACCEPTED.includes(extension)) {
        action.setError(new Error("Supported RFP files are PDF, DOCX, XLSX, CSV, and TXT."));
        return;
      }
    }
    const result = await action.run(async () => {
      const project = initial || await post<Project>("/projects", {
        name: name.trim(),
        customer_name: customer.trim(),
        description: "Customer RFP",
        domain: "infrastructure",
        requirements_text: rfp.trim(),
        currency: projectCurrency,
        idempotency_key: uniqueId(),
      });
      if (file) {
        const body = new FormData();
        body.append("file", file);
        await post(`/projects/${project.id}/documents`, body);
        const documents = await get<DocumentList>(`/projects/${project.id}/documents`);
        const failed = documents.items.filter((item) => item.status === "failed");
        if (failed.length) throw new Error("The RFP could not be read. Try another file or paste the text.");
      }
      const workflow = await post<Workflow>(`/projects/${project.id}/analyze`, {
        mode: "analysis",
        idempotency_key: uniqueId(),
      });
      return { project, workflow };
    }, "RFP Analysis started.");
    if (result.ok) {
      refreshAll();
      router.push(projectUrl(result.data.project.id, "requirements"));
    }
  }

  if (initial?.archived_at) {
    return (
      <Panel>
        <EmptyState icon={FileUp} title="This project is archived" description="Restore the project before adding an RFP." action={<Button asChild><Link href={projectUrl(initial.id)}>Open project</Link></Button>} />
      </Panel>
    );
  }

  return (
    <>
      <PageHeader
        title="New Project"
        description="Upload or paste the customer RFP, then begin RFP Analysis."
      />
      <form onSubmit={begin} className="max-w-3xl space-y-5">
        {blocked && (
          <Alert tone="warning" title="Unable to create a new project">
            {trial.data?.restrictions.join(" ")} <Link href="/usage" className="font-medium underline">View trial details</Link>
          </Alert>
        )}
        {noAnalyses && (
          <Alert tone="warning" title="No analyses remaining">
            This account has no RFP analyses left. You can still review existing projects.
          </Alert>
        )}
        <ErrorState error={trial.error} retry={trial.reload} />
        <Panel title="Customer RFP" description="Add the RFP as a file, pasted text, or both.">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Project name" className="sm:col-span-2">
                <Input required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} placeholder="Customer RFP" />
              </Field>
              <Field label="Customer">
                <Input maxLength={200} value={customer} onChange={(event) => setCustomer(event.target.value)} placeholder="Customer organization" />
              </Field>
              <CurrencyField value={projectCurrency} onChange={setProjectCurrency} />
            </div>
            <Field label="Upload RFP" hint="PDF, DOCX, XLSX, CSV, or TXT.">
              <Input
                ref={fileInput}
                type="file"
                accept=".pdf,.docx,.xlsx,.csv,.txt"
                onChange={(event) => setFile(event.target.files?.[0] || null)}
              />
            </Field>
            <Field label="Paste RFP" hint="Use this when you do not have a file, or to add text that is not in the upload.">
              <Textarea rows={10} maxLength={50000} value={rfp} onChange={(event) => setRfp(event.target.value)} placeholder="Paste the customer RFP here." />
            </Field>
            <p className="text-xs text-slate-500">
              {trial.data ? `${trial.data.analyses.remaining} of ${trial.data.analyses.limit} analyses remaining.` : "Loading allowance…"} Beginning analysis uses one analysis.
            </p>
          </div>
        </Panel>
        <ErrorState error={action.error} />
        <div className="flex justify-end">
          <Button type="submit" loading={action.pending} disabled={Boolean(blocked) || noAnalyses}>
            <Play /> Begin RFP Analysis
          </Button>
        </div>
      </form>
    </>
  );
}
