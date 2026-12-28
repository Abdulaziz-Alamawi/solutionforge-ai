"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, FolderKanban } from "lucide-react";
import { useSession } from "@/features/auth/session";
import { useApi } from "@/hooks/use-api";
import { patch, post } from "@/services/api";
import type { DocumentList, Domain, Items, Project, ProjectFields, Trial } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState, StatusBadge } from "@/components/ui/feedback";
import { Checkbox, Field, Textarea } from "@/components/ui/form";
import { ErrorState, PageHeader, Resource } from "@/components/shared/resource";
import { useAction, useToast } from "@/components/shared/actions";
import { BulletList } from "@/components/shared/data-view";
import { DocumentManager } from "@/features/documents/document-manager";
import { EstimatePanel, LaunchAnalysis, TrialQuotas } from "@/features/workflows/launch-analysis";
import { BasicProjectFields, ListTextField, projectFields, validateProject } from "./project-fields";
import { cn, humanize, projectUrl, uniqueId } from "@/lib/utils";

const STEPS = [
  "Project Information",
  "Technology Domain",
  "Upload Documents",
  "Define Objectives",
  "Review Requirements",
  "Review Estimated Usage",
  "Start AI Analysis",
];

export function WizardPage() {
  const params = useSearchParams();
  const id = params.get("project");
  const existing = useApi<Project>(id ? `/projects/${encodeURIComponent(id)}` : null);
  const { user } = useSession();

  if (id) {
    return (
      <Resource query={existing}>
        {(project) => <Wizard key={project.id} initial={project} />}
      </Resource>
    );
  }
  return <Wizard key="new" currency={user.preferences?.default_currency || "SAR"} />;
}

function Wizard({ initial, currency = "SAR" }: { initial?: Project; currency?: string }) {
  const router = useRouter();
  const notify = useToast();
  const domains = useApi<Items<Domain>>("/domains");
  const trial = useApi<Trial>("/trial/status");
  const [project, setProject] = useState<Project | null>(initial || null);
  const [step, setStep] = useState(initial ? 2 : 0);
  const [fields, setFields] = useState<ProjectFields>(
    initial
      ? projectFields(initial)
      : {
          name: "",
          customer_name: "",
          description: "",
          domain: "",
          additional_domains: [],
          objectives: [],
          requirements_text: "",
          constraints: [],
          currency,
        },
  );
  const creationKey = useRef<string | null>(null);
  const action = useAction();
  const documents = useApi<DocumentList>(project ? `/projects/${project.id}/documents` : null);
  const heading = useRef<HTMLDivElement>(null);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  const change = (changes: Partial<ProjectFields>) => setFields((current) => ({ ...current, ...changes }));

  async function save(): Promise<Project> {
    const invalid = validateProject(fields);
    if (invalid) throw new Error(invalid);
    const body = {
      ...fields,
      name: fields.name.trim(),
      additional_domains: fields.additional_domains.filter((domain) => domain !== fields.domain),
    };
    if (project) {
      const current = projectFields(project);
      const changes = Object.fromEntries(
        Object.entries(body).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(current[key as keyof ProjectFields])),
      );
      if (!Object.keys(changes).length) return project;
      const updated = await patch<Project>(`/projects/${project.id}`, changes);
      setProject(updated);
      return updated;
    }
    if (!creationKey.current) creationKey.current = uniqueId();
    const created = await post<Project>("/projects", { ...body, idempotency_key: creationKey.current });
    setProject(created);
    return created;
  }

  async function next(event: FormEvent) {
    event.preventDefault();
    if (step === 0) {
      if (!fields.name.trim()) {
        action.setError(new Error("Enter a project name."));
        return;
      }
      if (!["SAR", "USD", "SAR,USD"].includes(fields.currency)) {
        action.setError(new Error("Choose SAR, USD, or both."));
        return;
      }
      action.setError(null);
      setStep(1);
      return;
    }
    const result = await action.run(async () => {
      const saved = await save();
      if (step === 4) {
        const docs = documents.data?.items || [];
        if (!saved.requirements_text.trim() && !docs.some((doc) => ["extracted", "partial"].includes(doc.status))) {
          throw new Error("Upload a readable document or enter project requirements before continuing.");
        }
        if (docs.some((doc) => doc.status === "failed")) {
          throw new Error("Return to Upload Documents and remove or reprocess the documents that failed extraction.");
        }
      }
      return saved;
    });
    if (result.ok) setStep((current) => Math.min(STEPS.length - 1, current + 1));
  }

  async function saveDraft() {
    const result = await action.run(save);
    if (result.ok) {
      notify("Project saved.");
      router.push(projectUrl(result.data.id));
    }
  }

  if (project?.archived_at) {
    return (
      <Panel>
        <EmptyState
          icon={FolderKanban}
          title="This project is archived"
          description="Restore the project before continuing its setup."
          action={<Button asChild><Link href={projectUrl(project.id)}>Open project</Link></Button>}
        />
      </Panel>
    );
  }

  const quotaBlocked = !project && trial.data && (trial.data.status !== "active" || trial.data.projects.remaining <= 0);
  const domainName = (key: string) => domains.data?.items.find((domain) => domain.key === key)?.name || key;

  return (
    <>
      <PageHeader
        title={initial ? "Continue project setup" : "New Project"}
        description="Create a project, add the customer RFP, and start RFP Analysis inside that project."
        actions={project ? <Button asChild variant="outline"><Link href={projectUrl(project.id)}>Open saved project</Link></Button> : undefined}
      />
      <div className="grid items-start gap-6 xl:grid-cols-[250px_minmax(0,1fr)]">
        <Panel contentClassName="p-3">
          <ol aria-label="Project setup steps" className="flex gap-1 overflow-x-auto xl:flex-col">
            {STEPS.map((label, index) => (
              <li key={label} className="shrink-0">
                <button
                  type="button"
                  disabled={index > step || action.pending}
                  aria-current={index === step ? "step" : undefined}
                  onClick={() => { action.setError(null); setStep(index); }}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors",
                    index === step ? "bg-indigo-50 font-semibold text-indigo-700" : index < step ? "text-slate-700 hover:bg-slate-50" : "text-slate-400",
                  )}
                >
                  <span className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                    index < step ? "bg-indigo-600 text-white" : index === step ? "border border-indigo-600 text-indigo-700" : "bg-slate-100 text-slate-500",
                  )}>
                    {index < step ? <Check className="size-3.5" /> : index + 1}
                  </span>
                  <span className="whitespace-nowrap">{label}</span>
                </button>
              </li>
            ))}
          </ol>
        </Panel>

        <div className="min-w-0 space-y-5">
          <div ref={heading} tabIndex={-1} className="focus:outline-none">
            <p className="text-xs font-medium text-slate-500">Step {step + 1} of {STEPS.length}</p>
          </div>
          {quotaBlocked && (
            <Alert tone="warning" title="Unable to create a new project">
              {trial.data?.restrictions.join(" ")} <Link href="/usage" className="font-medium underline">View trial details</Link>
            </Alert>
          )}
          <ErrorState error={trial.error} retry={trial.reload} />

          {step < 5 && (
            <form onSubmit={next} className="space-y-5">
              {step === 0 && (
                <Panel title="Project information" description="Identify the project, customer, and currency used for cost estimates.">
                  <BasicProjectFields value={fields} onChange={change} />
                </Panel>
              )}
              {step === 1 && (
                <Panel title="Technology domain" description="Choose the primary domain. The orchestrator uses it to select relevant specialist agents.">
                  <Resource query={domains}>
                    {(data) => (
                      <div className="space-y-6">
                        <fieldset>
                          <legend className="sr-only">Primary technology domain</legend>
                          <div className="grid gap-3 sm:grid-cols-2">
                            {data.items.map((domain, index) => (
                              <label key={domain.key} className={cn(
                                "flex cursor-pointer gap-3 rounded-xl border p-4 transition-colors",
                                fields.domain === domain.key ? "border-indigo-500 bg-indigo-50/60 ring-1 ring-indigo-500" : "border-slate-200 hover:border-indigo-200",
                              )}>
                                <input
                                  type="radio"
                                  name="domain"
                                  value={domain.key}
                                  checked={fields.domain === domain.key}
                                  onChange={() => change({ domain: domain.key, additional_domains: fields.additional_domains.filter((key) => key !== domain.key) })}
                                  className="mt-1 accent-indigo-600"
                                  required
                                />
                                <span>
                                  <span className="block text-sm font-semibold text-slate-900">
                                    <span className="mr-1.5 text-slate-400">{index < 26 ? `${String.fromCharCode(65 + index)}.` : ""}</span>
                                    {domain.name}
                                  </span>
                                  <span className="mt-1 block text-xs leading-relaxed text-slate-500">{domain.description}</span>
                                </span>
                              </label>
                            ))}
                          </div>
                        </fieldset>
                        {fields.domain && (
                          <fieldset className="border-t border-slate-100 pt-5">
                            <legend className="pr-3 text-sm font-medium text-slate-800">Additional domains (optional)</legend>
                            <div className="mt-2 grid gap-3 sm:grid-cols-2">
                              {data.items.filter((domain) => domain.key !== fields.domain).map((domain) => (
                                <Checkbox
                                  key={domain.key}
                                  label={domain.name}
                                  checked={fields.additional_domains.includes(domain.key)}
                                  onCheckedChange={(checked) => change({
                                    additional_domains: checked
                                      ? [...fields.additional_domains, domain.key]
                                      : fields.additional_domains.filter((key) => key !== domain.key),
                                  })}
                                />
                              ))}
                            </div>
                          </fieldset>
                        )}
                        {!project && (
                          <Alert>
                            Continuing creates and saves this project so you can upload documents. Creating a project uses one project from your allowance.
                            {trial.data && ` You have ${trial.data.projects.remaining} remaining.`}
                          </Alert>
                        )}
                      </div>
                    )}
                  </Resource>
                </Panel>
              )}
              {step === 2 && project && <DocumentManager projectId={project.id} editable={trial.data?.status === "active"} />}
              {step === 3 && (
                <Panel title="Define objectives" description="Describe the outcomes the customer expects and any limits the solution must respect.">
                  <div className="space-y-5">
                    <ListTextField label="Business and technical objectives" value={fields.objectives} onChange={(objectives) => change({ objectives })} rows={6} hint="Enter one objective per line, up to 30 objectives." />
                    <ListTextField label="Constraints" value={fields.constraints} onChange={(constraints) => change({ constraints })} rows={5} hint="For example, deployment location, existing systems, deadlines, or budget limits. Enter one constraint per line." />
                  </div>
                </Panel>
              )}
              {step === 4 && (
                <Panel title="Review requirements" description="Review the source material before analysis. AI will extract a structured requirements matrix when the workflow starts.">
                  <div className="space-y-5">
                    <dl className="grid gap-4 rounded-lg bg-slate-50 p-4 text-sm sm:grid-cols-3">
                      <div><dt className="text-xs text-slate-500">Project</dt><dd className="mt-1 font-medium">{fields.name}</dd></div>
                      <div><dt className="text-xs text-slate-500">Domain</dt><dd className="mt-1 font-medium">{domainName(fields.domain)}</dd></div>
                      <div><dt className="text-xs text-slate-500">Additional domains</dt><dd className="mt-1">{fields.additional_domains.map(domainName).join(", ") || "None"}</dd></div>
                    </dl>
                    <Resource query={documents}>
                      {(data) => (
                        <div>
                          <div className="mb-2 flex items-center justify-between">
                            <h3 className="text-sm font-semibold">Uploaded documents</h3>
                            <Button size="sm" variant="ghost" onClick={() => setStep(2)}>Manage documents</Button>
                          </div>
                          {data.items.length ? (
                            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                              {data.items.map((doc) => (
                                <li key={doc.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm">
                                  <span className="break-all">{doc.filename}</span><StatusBadge status={doc.status} />
                                </li>
                              ))}
                            </ul>
                          ) : <p className="text-sm text-slate-500">No documents uploaded. Enter requirements below or return to the upload step.</p>}
                        </div>
                      )}
                    </Resource>
                    <Field label="Additional or manually entered requirements" hint="Include requirements that are not present in uploaded documents, or enter all requirements here if you have no documents.">
                      <Textarea rows={8} maxLength={50000} value={fields.requirements_text} onChange={(e) => change({ requirements_text: e.target.value })} />
                    </Field>
                    <div className="grid gap-5 sm:grid-cols-2">
                      <div><h3 className="mb-2 text-sm font-semibold">Objectives</h3><BulletList items={fields.objectives} /></div>
                      <div><h3 className="mb-2 text-sm font-semibold">Constraints</h3><BulletList items={fields.constraints} /></div>
                    </div>
                  </div>
                </Panel>
              )}
              <ErrorState error={action.error} />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" disabled={step === 0 || action.pending} onClick={() => { action.setError(null); setStep(step - 1); }}>
                  <ArrowLeft /> Back
                </Button>
                <div className="flex flex-wrap gap-2">
                  {project && <Button variant="ghost" disabled={action.pending} onClick={() => void saveDraft()}>Save and exit</Button>}
                  <Button type="submit" loading={action.pending} disabled={Boolean(quotaBlocked && step === 1)}>
                    {step === 1 && !project ? "Create project and continue" : "Continue"} <ArrowRight />
                  </Button>
                </div>
              </div>
            </form>
          )}

          {step === 5 && project && (
            <>
              <Panel title="Review estimated usage" description={`Estimated AI usage for ${project.name}.`}>
                <EstimatePanel projectId={project.id} />
              </Panel>
              <Panel title="Your remaining allowance" action={trial.data ? <StatusBadge status={trial.data.status} /> : undefined}>
                <Resource query={trial}>{(data) => <TrialQuotas trial={data} />}</Resource>
              </Panel>
              <div className="flex justify-between gap-3">
                <Button variant="outline" onClick={() => setStep(4)}><ArrowLeft /> Back</Button>
                <Button onClick={() => setStep(6)}>Continue <ArrowRight /></Button>
              </div>
            </>
          )}

          {step === 6 && project && (
            <>
              <Panel title="Project summary">
                <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    ["Project", project.name],
                    ["Domain", domainName(project.domain)],
                    ["Documents", String(documents.data?.items.length ?? 0)],
                    ["Status", humanize(project.status)],
                  ].map(([label, value]) => (
                    <div key={label}><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 font-medium break-words">{value}</dd></div>
                  ))}
                </dl>
              </Panel>
              <LaunchAnalysis project={project} initialMode="analysis" showEstimate={false} onStarted={() => router.push(projectUrl(project.id, "requirements"))} />
              <div className="flex justify-between gap-3">
                <Button variant="outline" onClick={() => setStep(5)}><ArrowLeft /> Back</Button>
                <Button asChild variant="ghost"><Link href={projectUrl(project.id)}>Finish later</Link></Button>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
