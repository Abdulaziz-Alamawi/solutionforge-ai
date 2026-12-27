"use client";

import { useState, type FormEvent } from "react";
import { FileSearch, Pencil, Search } from "lucide-react";
import { useProject } from "@/features/projects/project-context";
import { useApi } from "@/hooks/use-api";
import { patch } from "@/services/api";
import type { BusinessRequirement, Requirement } from "@/types/deliverables";
import type { Items, WorkflowDetail } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Alert, Badge, EmptyState, StatusBadge } from "@/components/ui/feedback";
import { THead, Table, TBody, TD, TH, TR  } from "@/components/ui/table";
import { ErrorState, Resource } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { BulletList, DataView, Disclosure, TextBlock } from "@/components/shared/data-view";
import { humanize } from "@/lib/utils";

function RequirementDialog({ requirement, onClose }: { requirement: Requirement; onClose: () => void }) {
  const { project, editable } = useProject();
  const [editing, setEditing] = useState(false);
  const [description, setDescription] = useState(requirement.description);
  const [priority, setPriority] = useState(requirement.priority);
  const action = useAction();

  async function save(event: FormEvent) {
    event.preventDefault();
    const result = await action.run(
      () => patch(`/projects/${project.id}/requirements/${requirement.id}`, { description: description.trim(), priority }),
      "Requirement saved.",
    );
    if (result.ok) onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !action.pending) onClose(); }} title={`Requirement ${requirement.code}`} description={`${humanize(requirement.category)} requirement`} className="max-w-2xl">
      <div className="space-y-5">
        {editing ? (
          <form onSubmit={save} className="space-y-4">
            <Field label="Requirement">
              <Textarea required maxLength={5000} rows={5} value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
            <Field label="Priority">
              <Select value={priority} onChange={(e) => setPriority(e.target.value as Requirement["priority"])}>
                <option value="mandatory">Mandatory</option>
                <option value="optional">Optional</option>
                <option value="unspecified">Unspecified</option>
              </Select>
            </Field>
            <Alert tone="warning">Editing this requirement marks existing deliverables as requiring a new review.</Alert>
            <ErrorState error={action.error} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
              <Button type="submit" loading={action.pending} disabled={!description.trim()}>Save requirement</Button>
            </div>
          </form>
        ) : (
          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold">{requirement.origin === "user_edited" ? "User-edited requirement" : "AI interpretation"}</h3>
              {editable && <Button size="sm" variant="outline" onClick={() => setEditing(true)}><Pencil /> Edit</Button>}
            </div>
            <TextBlock>{requirement.description}</TextBlock>
          </div>
        )}
        <div>
          <h3 className="mb-2 text-sm font-semibold">Original source statement</h3>
          <blockquote className="border-l-2 border-slate-300 pl-4">
            {requirement.original_text ? <TextBlock>{requirement.original_text}</TextBlock> : <p className="text-sm text-slate-500">No original statement was recorded.</p>}
          </blockquote>
        </div>
        {requirement.details?.grounded === false && (
          <Alert tone="warning">This requirement could not be matched to the original source text. Verify it before relying on it.</Alert>
        )}
        <div>
          <h3 className="mb-2 text-sm font-semibold">Sources</h3>
          {requirement.source_refs?.length ? (
            <ul className="space-y-2">
              {requirement.source_refs.map((source, index) => (
                <li key={`${source.id}-${index}`} className="text-sm text-slate-700">
                  <span className="font-medium">{source.title}</span>
                  {source.location && <span className="text-slate-500"> · {source.location}</span>}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-slate-500">No source references recorded.</p>}
        </div>
      </div>
    </Dialog>
  );
}

export function RequirementsTab({ includeAnalysis = false }: { includeAnalysis?: boolean }) {
  const { project, workflows } = useProject();
  const query = useApi<{ items: Requirement[]; business: BusinessRequirement[] }>(`/projects/${project.id}/requirements`);
  const [search, setSearch] = useState("");
  const [priority, setPriority] = useState("");
  const [category, setCategory] = useState("");
  const [selected, setSelected] = useState<Requirement | null>(null);
  const latest = workflows[0];
  const workflow = useApi<WorkflowDetail>(includeAnalysis && latest ? `/workflows/${latest.id}` : null);

  return (
    <div className="space-y-5">
      {includeAnalysis && latest && (
        <Resource query={workflow}>
          {(data) => {
            const rfp = data.agent_results.rfp_analyst;
            if (!rfp) return <Alert>The latest workflow has not yet produced an RFP analysis.</Alert>;
            return (
              <div className="space-y-5">
                <Panel title="RFP summary"><TextBlock>{String(rfp.summary || "")}</TextBlock></Panel>
                <div className="grid gap-5 lg:grid-cols-2">
                  {["missing_information", "contradictions", "critical_decisions", "risks", "clarification_questions"].map((key) => (
                    <Panel key={key} title={humanize(key)}>
                      <BulletList items={Array.isArray(rfp[key]) ? rfp[key] as unknown[] : []} />
                    </Panel>
                  ))}
                </div>
              </div>
            );
          }}
        </Resource>
      )}
      <Resource query={query}>
        {(data) => {
          const term = search.trim().toLowerCase();
          const filtered = data.items.filter((item) =>
            (!priority || item.priority === priority) &&
            (!category || item.category === category) &&
            (!term || `${item.code} ${item.description} ${item.original_text}`.toLowerCase().includes(term)),
          );
          const business = new Map<string, BusinessRequirement[]>();
          for (const item of data.business) business.set(item.kind, [...(business.get(item.kind) || []), item]);

          return (
            <>
              <Panel title={`Requirements matrix (${data.items.length})`} description="Extracted requirements are distinguished from the original statements in your documents." contentClassName="p-0">
                {data.items.length === 0 ? (
                  <EmptyState icon={FileSearch} title="No extracted requirements" description="Start an AI analysis to extract and classify requirements from this project's documents." />
                ) : (
                  <>
                    <div className="grid gap-3 p-4 md:grid-cols-[minmax(0,1fr)_180px_180px]">
                      <div className="relative">
                        <Search className="pointer-events-none absolute top-3 left-3 size-4 text-slate-400" />
                        <Input aria-label="Search requirements" placeholder="Search requirements" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
                      </div>
                      <Select aria-label="Filter by priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
                        <option value="">All priorities</option>
                        <option value="mandatory">Mandatory</option>
                        <option value="optional">Optional</option>
                        <option value="unspecified">Unspecified</option>
                      </Select>
                      <Select aria-label="Filter by category" value={category} onChange={(e) => setCategory(e.target.value)}>
                        <option value="">All categories</option>
                        {Array.from(new Set(data.items.map((item) => item.category))).map((value) => <option key={value} value={value}>{humanize(value)}</option>)}
                      </Select>
                    </div>
                    <Table>
                      <THead>
                        <TR><TH>Code</TH><TH>Requirement</TH><TH>Priority</TH><TH>Category</TH><TH>Confidence</TH></TR>
                      </THead>
                      <TBody>
                        {filtered.map((item) => (
                          <TR key={item.id}>
                            <TD className="whitespace-nowrap">
                              <button type="button" onClick={() => setSelected(item)} className="font-medium text-indigo-600 hover:underline">{item.code}</button>
                            </TD>
                            <TD className="min-w-72 max-w-xl">
                              <button type="button" onClick={() => setSelected(item)} className="text-left leading-relaxed hover:text-indigo-600">{item.description}</button>
                              <div className="mt-1.5 flex flex-wrap gap-1.5">
                                {item.origin === "user_edited" && <Badge tone="info">User edited</Badge>}
                                {item.details?.grounded === false && <Badge tone="warning">Source not matched</Badge>}
                              </div>
                            </TD>
                            <TD><StatusBadge status={item.priority} /></TD>
                            <TD>{humanize(item.category)}</TD>
                            <TD><Badge tone={item.confidence === "low" ? "warning" : "neutral"}>{humanize(item.confidence)}</Badge></TD>
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                    {!filtered.length && <EmptyState icon={Search} title="No matching requirements" compact />}
                  </>
                )}
              </Panel>
              {business.size > 0 && (
                <Panel title="Business analysis">
                  <div className="space-y-3">
                    {Array.from(business.entries()).map(([kind, items]) => (
                      <Disclosure key={kind} title={`${humanize(kind)} (${items.length})`}>
                        <BulletList items={items.map((item) => item.description)} />
                        {items.some((item) => Object.keys(item.details || {}).length > 0) && (
                          <div className="mt-3"><DataView value={items.filter((item) => Object.keys(item.details || {}).length > 0).map((item) => item.details)} /></div>
                        )}
                      </Disclosure>
                    ))}
                  </div>
                </Panel>
              )}
            </>
          );
        }}
      </Resource>
      <Panel title="Requirements entered by you">
        {project.requirements_text ? <TextBlock>{project.requirements_text}</TextBlock> : <p className="text-sm text-slate-500">No manual requirements were entered. You can edit project information from the Overview tab.</p>}
      </Panel>
      {selected && <RequirementDialog requirement={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

export type RequirementItems = Items<Requirement>;
