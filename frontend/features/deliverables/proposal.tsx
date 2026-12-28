"use client";

import { useEffect, useState } from "react";
import { Download, FileText, History, Pencil, Save } from "lucide-react";
import { useProject } from "@/features/projects/project-context";
import { useApi } from "@/hooks/use-api";
import { put } from "@/services/api";
import type { ProposalResponse, ProposalSection, ProposalVersion } from "@/types/deliverables";
import type { Validation } from "@/types/api";
import { Card, Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { Alert, EmptyState, StatusBadge } from "@/components/ui/feedback";
import { ErrorState, Resource } from "@/components/shared/resource";
import { ConfirmButton, DownloadButton, useAction } from "@/components/shared/actions";
import { BulletList } from "@/components/shared/data-view";
import { ApprovalsPanel } from "@/features/workflows/approvals";
import { cn, formatDate } from "@/lib/utils";

interface Draft {
  title: string;
  sections: ProposalSection[];
  include_diagrams: boolean;
  prepared_by: string;
  customer_name: string;
  customer_id: string;
  customer_contact: string;
  customer_email: string;
  customer_phone: string;
  rfp_reference: string;
  proposal_reference: string;
  proposal_date: string;
  validity: string;
  commercial_terms: string;
  base_version: number;
}

function toDraft(data: ProposalResponse): Draft | null {
  if (!data.proposal || !data.current) return null;
  return {
    title: data.proposal.title,
    sections: [...data.current.sections].sort((a, b) => a.number - b.number),
    include_diagrams: data.current.settings?.include_diagrams ?? true,
    prepared_by: data.current.settings?.prepared_by ?? "",
    customer_name: data.current.settings?.customer_name || "",
    customer_id: data.current.settings?.customer_id || "",
    customer_contact: data.current.settings?.customer_contact || "",
    customer_email: data.current.settings?.customer_email || "",
    customer_phone: data.current.settings?.customer_phone || "",
    rfp_reference: data.current.settings?.rfp_reference || "",
    proposal_reference: data.current.settings?.proposal_reference || "",
    proposal_date: data.current.settings?.proposal_date || "",
    validity: data.current.settings?.validity || "",
    commercial_terms: data.current.settings?.commercial_terms || "",
    base_version: data.proposal.current_version,
  };
}

export function ProposalTab() {
  const { project } = useProject();
  const query = useApi<ProposalResponse>(`/projects/${project.id}/proposals`);
  return (
    <Resource query={query}>
      {(data) => data.proposal && data.current ? (
        <ProposalEditor key={data.proposal.id} data={data} />
      ) : (
        <Card>
          <EmptyState icon={FileText} title="No proposal yet" description="Continue the analyzed RFP case to draft the proposal with all 20 standard sections." />
        </Card>
      )}
    </Resource>
  );
}

function ProposalEditor({ data }: { data: ProposalResponse }) {
  const { project, proposalEditable } = useProject();
  const [draft, setDraft] = useState<Draft>(() => toDraft(data)!);
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState(0);
  const [changeNote, setChangeNote] = useState("");
  const [version, setVersion] = useState<number | null>(null);
  const [validation, setValidation] = useState<Validation | null>(null);
  const action = useAction();
  const currentVersion = data.proposal!.current_version;

  const [previous, setPrevious] = useState({ data, editing });
  if (previous.data !== data || previous.editing !== editing) {
    setPrevious({ data, editing });
    if (!editing) {
      const next = toDraft(data);
      if (next) setDraft(next);
    }
  }

  const initial = toDraft(data)!;
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const conflict = editing && draft.base_version !== currentVersion;

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function save() {
    if (!draft.title.trim()) {
      action.setError(new Error("Enter a proposal title."));
      return;
    }
    const result = await action.run(
      () => put<{ message: string; version: number; validation: Validation | null }>(`/projects/${project.id}/proposals`, {
        title: draft.title.trim(),
        sections: draft.sections,
        settings: {
          include_diagrams: draft.include_diagrams,
          prepared_by: draft.prepared_by.trim(),
          customer_name: draft.customer_name.trim(),
          customer_id: draft.customer_id.trim(),
          customer_contact: draft.customer_contact.trim(),
          customer_email: draft.customer_email.trim(),
          customer_phone: draft.customer_phone.trim(),
          rfp_reference: draft.rfp_reference.trim(),
          proposal_reference: draft.proposal_reference.trim(),
          proposal_date: draft.proposal_date.trim(),
          validity: draft.validity.trim(),
          commercial_terms: draft.commercial_terms.trim(),
        },
        base_version: draft.base_version,
        change_note: changeNote.trim() || "Edited by user",
      }),
      "Proposal version saved.",
    );
    if (result.ok) {
      setValidation(result.data.validation);
      setEditing(false);
      setChangeNote("");
    }
  }

  const section = draft.sections[selected] || draft.sections[0];

  return (
    <div className="space-y-5">
      <Panel
        title={data.proposal!.title}
        description={`Version ${currentVersion} · Updated ${formatDate(data.proposal!.updated_at, true)}`}
        action={<StatusBadge status={data.proposal!.status} />}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-wrap items-start gap-2">
            <DownloadButton path={`/projects/${project.id}/exports/pdf`} filename={`solutionforge-${project.id.slice(0, 8)}.pdf`} disabled={dirty}><Download /> PDF</DownloadButton>
            <DownloadButton path={`/projects/${project.id}/exports/docx`} filename={`solutionforge-${project.id.slice(0, 8)}.docx`} disabled={dirty}><Download /> DOCX</DownloadButton>
            <DownloadButton path={`/projects/${project.id}/exports/xlsx`} filename={`solutionforge-${project.id.slice(0, 8)}.xlsx`} disabled={dirty}><Download /> XLSX</DownloadButton>
            <DownloadButton path={`/projects/${project.id}/exports/csv`} filename={`solutionforge-${project.id.slice(0, 8)}.csv`} disabled={dirty}><Download /> CSV</DownloadButton>
          </div>
          {!editing && (
            <Button size="sm" disabled={!proposalEditable} onClick={() => { setDraft(toDraft(data)!); setEditing(true); }}>
              <Pencil /> Edit proposal
            </Button>
          )}
        </div>
        <p className="mt-3 text-xs text-slate-500">Exports use the latest saved version. Review and approve the proposal before sharing it externally.</p>
      </Panel>

      <Panel title="Proposal details" description="Edit the customer and commercial details before export. Uncertain prices stay marked as estimates.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Customer name"><Input maxLength={200} value={draft.customer_name} disabled={!proposalEditable} onChange={(e) => setDraft({ ...draft, customer_name: e.target.value })} /></Field>
          <Field label="Customer ID"><Input maxLength={80} value={draft.customer_id} disabled={!proposalEditable} onChange={(e) => setDraft({ ...draft, customer_id: e.target.value })} /></Field>
          <Field label="RFP reference"><Input maxLength={120} value={draft.rfp_reference} disabled={!proposalEditable} onChange={(e) => setDraft({ ...draft, rfp_reference: e.target.value })} /></Field>
          <Field label="Proposal reference"><Input maxLength={120} value={draft.proposal_reference} disabled={!proposalEditable} onChange={(e) => setDraft({ ...draft, proposal_reference: e.target.value })} /></Field>
          <Field label="Contact"><Input maxLength={200} value={draft.customer_contact} disabled={!proposalEditable} onChange={(e) => setDraft({ ...draft, customer_contact: e.target.value })} /></Field>
          <Field label="Contact email"><Input maxLength={200} value={draft.customer_email} disabled={!proposalEditable} onChange={(e) => setDraft({ ...draft, customer_email: e.target.value })} /></Field>
          <Field label="Contact phone"><Input maxLength={80} value={draft.customer_phone} disabled={!proposalEditable} onChange={(e) => setDraft({ ...draft, customer_phone: e.target.value })} /></Field>
          <Field label="Prepared by"><Input maxLength={200} value={draft.prepared_by} disabled={!proposalEditable} onChange={(e) => setDraft({ ...draft, prepared_by: e.target.value })} /></Field>
          <Field label="Date"><Input maxLength={40} value={draft.proposal_date} disabled={!proposalEditable} onChange={(e) => setDraft({ ...draft, proposal_date: e.target.value })} /></Field>
          <Field label="Validity"><Input maxLength={120} value={draft.validity} disabled={!proposalEditable} onChange={(e) => setDraft({ ...draft, validity: e.target.value })} /></Field>
          <Field label="Commercial terms" className="sm:col-span-2"><Textarea rows={3} maxLength={4000} value={draft.commercial_terms} disabled={!proposalEditable} onChange={(e) => setDraft({ ...draft, commercial_terms: e.target.value })} /></Field>
        </div>
        <div className="mt-4 flex justify-end">
          <Button size="sm" disabled={!proposalEditable || !dirty} loading={action.pending} onClick={() => void save()}>
            Save proposal details
          </Button>
        </div>
      </Panel>

      {data.proposal!.status === "outdated" && (
        <Alert tone="warning">This proposal is outdated because the project changed. Review it and run a new workflow if upstream deliverables need to be regenerated.</Alert>
      )}
      {validation && (
        <Alert tone={validation.passed ? "success" : "warning"} title={validation.passed ? "Saved proposal passed validation" : "Saved proposal needs attention"}>
          {validation.issues.length > 0 && <BulletList items={validation.issues} />}
        </Alert>
      )}
      {conflict && (
        <Alert tone="danger" title="A newer proposal version is available">
          Your unsaved changes are based on version {draft.base_version}. Discard them to load version {currentVersion}.
        </Alert>
      )}

      {editing && (
        <Panel title="Proposal settings">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Proposal title" className="sm:col-span-2">
              <Input required maxLength={300} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            </Field>
            <Field label="Prepared by">
              <Input maxLength={200} value={draft.prepared_by} onChange={(e) => setDraft({ ...draft, prepared_by: e.target.value })} />
            </Field>
            <div className="flex items-end pb-2">
              <Checkbox label="Include architecture diagrams in exports" checked={draft.include_diagrams} onCheckedChange={(include_diagrams) => setDraft({ ...draft, include_diagrams })} />
            </div>
          </div>
        </Panel>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
        <Card className="p-2">
          <div className="p-2 lg:hidden">
            <Select aria-label="Proposal section" value={selected} onChange={(e) => setSelected(Number(e.target.value))}>
              {draft.sections.map((item, index) => <option key={item.number} value={index}>{item.number}. {item.title}</option>)}
            </Select>
          </div>
          <nav aria-label="Proposal sections" className="hidden lg:block">
            <ul className="space-y-0.5">
              {draft.sections.map((item, index) => (
                <li key={item.number}>
                  <button
                    type="button"
                    aria-current={index === selected ? "true" : undefined}
                    onClick={() => setSelected(index)}
                    className={cn("flex w-full gap-2 rounded-md px-3 py-2 text-left text-xs leading-5", index === selected ? "bg-indigo-50 font-semibold text-indigo-700" : "text-slate-600 hover:bg-slate-50")}
                  >
                    <span className="w-4 shrink-0 tabular-nums">{item.number}</span>{item.title}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        </Card>

        <Panel title={`${section.number}. ${section.title}`}>
          {editing ? (
            <Field label="Section content">
              <Textarea
                rows={18}
                maxLength={50000}
                value={section.content}
                onChange={(e) => setDraft({
                  ...draft,
                  sections: draft.sections.map((item) => item.number === section.number ? { ...item, content: e.target.value } : item),
                })}
              />
            </Field>
          ) : (
            <ProposalContent content={section.content} />
          )}
          <div className="mt-5 flex justify-between gap-2 border-t border-slate-100 pt-4">
            <Button variant="ghost" size="sm" disabled={selected === 0} onClick={() => setSelected(selected - 1)}>Previous section</Button>
            <Button variant="ghost" size="sm" disabled={selected >= draft.sections.length - 1} onClick={() => setSelected(selected + 1)}>Next section</Button>
          </div>
        </Panel>
      </div>

      {editing && (
        <Panel title="Save changes" description="Saving creates a new version and runs validation.">
          <div className="space-y-4">
            <Field label="Change note">
              <Input maxLength={500} value={changeNote} onChange={(e) => setChangeNote(e.target.value)} placeholder="Describe what changed" />
            </Field>
            <ErrorState error={action.error} />
            <div className="flex flex-wrap justify-end gap-2">
              {dirty ? (
                <ConfirmButton
                  variant="outline"
                  title="Discard unsaved changes?"
                  description="Your unsaved proposal edits will be lost."
                  confirmLabel="Discard changes"
                  destructive
                  disabled={action.pending}
                  onConfirm={async () => { setEditing(false); setDraft(toDraft(data)!); }}
                >
                  Discard changes
                </ConfirmButton>
              ) : <Button variant="outline" onClick={() => setEditing(false)}>Cancel editing</Button>}
              <Button loading={action.pending} disabled={!proposalEditable || conflict || !dirty} onClick={() => void save()}><Save /> Save new version</Button>
            </div>
          </div>
        </Panel>
      )}

      <Panel title="Version history" contentClassName="p-0">
        <ul className="divide-y divide-slate-100">
          {data.versions.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  Version {item.version}
                  {item.version === currentVersion && <span className="ml-2 text-xs font-normal text-indigo-600">Current</span>}
                </p>
                <p className="mt-0.5 text-xs break-words text-slate-500">{item.change_note} · {formatDate(item.created_at, true)}</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => setVersion(item.version)}><History /> View</Button>
            </li>
          ))}
        </ul>
      </Panel>

      <ApprovalsPanel projectId={project.id} pendingOnly hideWhenEmpty />

      {version !== null && (
        <VersionDialog
          projectId={project.id}
          version={version}
          canRestore={proposalEditable && !editing}
          onClose={() => setVersion(null)}
          onRestore={(old) => {
            const next = toDraft(data)!;
            setDraft({
              ...next,
              sections: [...old.sections].sort((a, b) => a.number - b.number),
              include_diagrams: old.settings?.include_diagrams ?? true,
              prepared_by: old.settings?.prepared_by ?? "",
              customer_name: old.settings?.customer_name || "",
              customer_id: old.settings?.customer_id || "",
              customer_contact: old.settings?.customer_contact || "",
              customer_email: old.settings?.customer_email || "",
              customer_phone: old.settings?.customer_phone || "",
              rfp_reference: old.settings?.rfp_reference || "",
              proposal_reference: old.settings?.proposal_reference || "",
              proposal_date: old.settings?.proposal_date || "",
              validity: old.settings?.validity || "",
              commercial_terms: old.settings?.commercial_terms || "",
            });
            setChangeNote(`Restored content from version ${old.version}`);
            setEditing(true);
            setSelected(0);
            setVersion(null);
          }}
        />
      )}
    </div>
  );
}

function ProposalContent({ content }: { content: string }) {
  if (!content.trim()) return <p className="text-sm text-slate-400">This section is empty.</p>;
  return (
    <div className="space-y-2 text-sm leading-7 break-words text-slate-700">
      {content.split(/\r?\n/).map((line, index) => {
        if (!line.trim()) return <div key={index} className="h-1" />;
        const heading = line.match(/^#{1,6}\s+(.*)$/);
        if (heading) return <h3 key={index} className="pt-2 text-base font-semibold text-slate-900">{heading[1]}</h3>;
        const bullet = line.match(/^\s*[-*]\s+(.*)$/);
        if (bullet) return <p key={index} className="flex gap-2 pl-1"><span aria-hidden="true">•</span><span>{bullet[1]}</span></p>;
        return <p key={index} className="whitespace-pre-wrap">{line}</p>;
      })}
    </div>
  );
}

function VersionDialog({
  projectId,
  version,
  canRestore,
  onClose,
  onRestore,
}: {
  projectId: string;
  version: number;
  canRestore: boolean;
  onClose: () => void;
  onRestore: (version: ProposalVersion) => void;
}) {
  const query = useApi<ProposalVersion>(`/projects/${projectId}/proposals/versions/${version}`);
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }} title={`Proposal version ${version}`} description="Read-only historical version." className="max-w-3xl">
      <Resource query={query}>
        {(data) => (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-500">
              <span>{formatDate(data.created_at, true)} · {data.change_note}</span>
              {canRestore && <Button size="sm" variant="outline" onClick={() => onRestore(data)}>Use this version as a draft</Button>}
            </div>
            <p className="text-sm text-slate-600">
              Prepared by: {data.settings?.prepared_by || "Not specified"} · Diagrams: {data.settings?.include_diagrams === false ? "Excluded" : "Included"}
            </p>
            {[...data.sections].sort((a, b) => a.number - b.number).map((section) => (
              <section key={section.number} className="border-t border-slate-100 pt-4">
                <h3 className="mb-2 font-semibold">{section.number}. {section.title}</h3>
                <ProposalContent content={section.content} />
              </section>
            ))}
          </div>
        )}
      </Resource>
    </Dialog>
  );
}
