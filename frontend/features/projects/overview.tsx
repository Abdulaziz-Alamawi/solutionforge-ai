"use client";

import { aiErrorMessage, workflowErrorTitle } from "@/lib/ai-errors";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, Pencil } from "lucide-react";
import { useProject } from "./project-context";
import { BasicProjectFields, DomainSelect, ListTextField, currencyLabel, projectFields, validateProject } from "./project-fields";
import { useApi } from "@/hooks/use-api";
import { patch } from "@/services/api";
import type { Domain, Items } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, Textarea } from "@/components/ui/form";
import { Alert, Badge, Progress, StatusBadge } from "@/components/ui/feedback";
import { ErrorState } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { BulletList, TextBlock } from "@/components/shared/data-view";
import { ApprovalsPanel } from "@/features/workflows/approvals";
import { formatDate, humanize, projectUrl } from "@/lib/utils";

function EditProject({ onClose }: { onClose: () => void }) {
  const { project } = useProject();
  const [fields, setFields] = useState(() => projectFields(project));
  const domains = useApi<Items<Domain>>("/domains");
  const action = useAction();
  const change = (changes: Partial<typeof fields>) => setFields((current) => ({ ...current, ...changes }));

  async function save(event: FormEvent) {
    event.preventDefault();
    const invalid = validateProject(fields);
    if (invalid) {
      action.setError(new Error(invalid));
      return;
    }
    const original = projectFields(project);
    const changes = Object.fromEntries(
      Object.entries(fields).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(original[key as keyof typeof fields])),
    );
    if (!Object.keys(changes).length) {
      onClose();
      return;
    }
    const result = await action.run(() => patch(`/projects/${project.id}`, changes), "Project updated.");
    if (result.ok) onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !action.pending) onClose(); }} title="Edit project" description="Update the information used to engineer this solution." className="max-w-3xl">
      <form onSubmit={save} className="space-y-5">
        <BasicProjectFields value={fields} onChange={change} />
        <ErrorState error={domains.error} retry={domains.reload} />
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-slate-800">Technology domain</p>
          <DomainSelect
            domains={domains.data?.items || []}
            value={fields.domain}
            onChange={(domain) => change({ domain, additional_domains: fields.additional_domains.filter((key) => key !== domain) })}
          />
        </div>
        <fieldset>
          <legend className="mb-3 text-sm font-medium text-slate-800">Additional domains</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {domains.data?.items.filter((domain) => domain.key !== fields.domain).map((domain) => (
              <Checkbox
                key={domain.key}
                label={domain.name}
                checked={fields.additional_domains.includes(domain.key)}
                onCheckedChange={(checked) => change({
                  additional_domains: checked ? [...fields.additional_domains, domain.key] : fields.additional_domains.filter((key) => key !== domain.key),
                })}
              />
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <ListTextField label="Objectives" value={fields.objectives} onChange={(objectives) => change({ objectives })} />
          <ListTextField label="Constraints" value={fields.constraints} onChange={(constraints) => change({ constraints })} />
        </div>
        <Field label="Requirements">
          <Textarea
            className="min-h-32"
            maxLength={50000}
            value={fields.requirements_text}
            onChange={(e) => change({ requirements_text: e.target.value })}
          />
        </Field>
        {project.status !== "draft" && <Alert tone="warning">Changing project information marks existing deliverables as requiring a new review.</Alert>}
        <ErrorState error={action.error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={action.pending} onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={action.pending}>Save project</Button>
        </div>
      </form>
    </Dialog>
  );
}

export function OverviewTab() {
  const { project, workflows, editable } = useProject();
  const domains = useApi<Items<Domain>>("/domains");
  const [editing, setEditing] = useState(false);
  const latest = workflows[0];
  const domainName = (key: string) => domains.data?.items.find((domain) => domain.key === key)?.name || key;

  return (
    <div className="space-y-5">
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel
          title="Project information"
          action={<Button size="sm" variant="outline" disabled={!editable} onClick={() => setEditing(true)}><Pencil /> Edit project</Button>}
        >
          <div className="space-y-5">
            {project.description ? <TextBlock>{project.description}</TextBlock> : <p className="text-sm text-slate-500">No description provided.</p>}
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                ["Customer", project.customer_name || "Not specified"],
                ["Primary domain", domainName(project.domain)],
                ["Currency", currencyLabel(project.currency)],
                ["Created", formatDate(project.created_at)],
                ["Last updated", formatDate(project.updated_at, true)],
                ["Status", project.archived_at ? "Archived" : humanize(project.status)],
              ].map(([label, value]) => (
                <div key={label}><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 text-sm font-medium break-words">{value}</dd></div>
              ))}
            </dl>
            {project.additional_domains.length > 0 && (
              <div>
                <p className="mb-2 text-xs text-slate-500">Additional domains</p>
                <div className="flex flex-wrap gap-1.5">{project.additional_domains.map((key) => <Badge key={key}>{domainName(key)}</Badge>)}</div>
              </div>
            )}
            <div className="grid gap-5 border-t border-slate-100 pt-5 sm:grid-cols-2">
              <div><h3 className="mb-2 text-sm font-semibold">Objectives</h3><BulletList items={project.objectives} /></div>
              <div><h3 className="mb-2 text-sm font-semibold">Constraints</h3><BulletList items={project.constraints} /></div>
            </div>
          </div>
        </Panel>

        <div className="space-y-5">
          <Panel title="Latest workflow" action={latest ? <StatusBadge status={latest.status} /> : undefined}>
            {latest ? (
              <div className="space-y-4">
                <div className="flex justify-between text-sm"><span>{humanize(latest.stage)}</span><span className="text-slate-500">{latest.progress}%</span></div>
                <Progress value={latest.progress} label="Latest workflow progress" />
                {latest.error && <Alert tone="danger" title={workflowErrorTitle(latest.error_code, latest.error)}>{aiErrorMessage(latest.error)}</Alert>}
              </div>
            ) : <p className="mb-4 text-sm text-slate-500">No AI workflow has been started for this project.</p>}
            <div className="mt-4 flex flex-col gap-2">
              <Button asChild><Link href={projectUrl(project.id, "analysis")}>{latest ? "View AI analysis" : "Go to AI analysis"}<ArrowRight /></Link></Button>
              {project.status === "draft" && !project.archived_at && (
                <Button asChild variant="outline"><Link href={`/new-solution?project=${encodeURIComponent(project.id)}`}>Continue guided setup</Link></Button>
              )}
            </div>
          </Panel>
          <Panel title="Deliverables" contentClassName="p-2">
            <ul>
              {[
                ["documents", "Documents"],
                ["requirements", "Requirements"],
                ["architecture", "Architecture"],
                ["products", "Products"],
                ["bom", "Bill of materials"],
                ["plan", "Implementation plan"],
                ["proposal", "Proposal"],
                ["quality", "QA & validation"],
              ].map(([tab, label]) => (
                <li key={tab}>
                  <Link href={projectUrl(project.id, tab)} className="flex items-center justify-between rounded-md px-3 py-2.5 text-sm text-slate-700 hover:bg-slate-50 hover:text-indigo-600">
                    {label}<ArrowRight className="size-3.5 text-slate-400" />
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
      <ApprovalsPanel projectId={project.id} pendingOnly hideWhenEmpty />
      <ErrorState error={domains.error} retry={domains.reload} />
      {editing && <EditProject onClose={() => setEditing(false)} />}
    </div>
  );
}
