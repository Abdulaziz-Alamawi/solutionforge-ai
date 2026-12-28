"use client";

import { useState } from "react";
import { Download, Network, Pencil, RefreshCw } from "lucide-react";
import { useProject } from "@/features/projects/project-context";
import { refreshAll, useApi } from "@/hooks/use-api";
import { post, put } from "@/services/api";
import type { Architecture, ArchitectureData } from "@/types/deliverables";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/feedback";
import { THead, Table, TBody, TD, TH, TR  } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { ErrorState, Resource } from "@/components/shared/resource";
import { DownloadButton, useAction } from "@/components/shared/actions";
import { BulletList, Disclosure, TextBlock } from "@/components/shared/data-view";
import { MermaidDiagram } from "./mermaid-diagram";
import { ArchitectureEditor } from "./architecture-editor";
import { humanize } from "@/lib/utils";

function isServerComponent(component: ArchitectureData["components"][number]) {
  const text = `${component.name} ${component.kind} ${component.layer} ${component.description}`.toLowerCase();
  return component.kind === "infrastructure" || /server|compute|host|cpu|ram|hypervisor/.test(text);
}

function ServerSpecs({ architecture }: { architecture: Architecture }) {
  const { project, editable } = useProject();
  const servers = architecture.data.components.filter(isServerComponent);
  const [drafts, setDrafts] = useState(() => servers.map((component) => ({ ...component })));
  const action = useAction();

  async function save() {
    const next: ArchitectureData = {
      ...architecture.data,
      components: architecture.data.components.map((component) => drafts.find((item) => item.key === component.key) || component),
    };
    const result = await action.run(() => put(`/projects/${project.id}/architecture`, next), "Server specifications saved.");
    if (result.ok) refreshAll();
  }

  if (!servers.length) return null;

  return (
    <Panel title="Suggested server specifications" description="Review the suggested servers and make any small edits before product research.">
      <div className="space-y-4">
        {drafts.map((component, index) => (
          <div key={component.key} className="grid gap-3 rounded-lg border border-slate-200 p-4 sm:grid-cols-2">
            <Field label="Server or component">
              <Input
                value={component.name}
                disabled={!editable}
                onChange={(event) => setDrafts((current) => current.map((item, i) => i === index ? { ...item, name: event.target.value } : item))}
              />
            </Field>
            <Field label="Layer">
              <Input
                value={component.layer}
                disabled={!editable}
                onChange={(event) => setDrafts((current) => current.map((item, i) => i === index ? { ...item, layer: event.target.value } : item))}
              />
            </Field>
            <Field label="Specifications" className="sm:col-span-2">
              <Textarea
                rows={3}
                value={component.description}
                disabled={!editable}
                onChange={(event) => setDrafts((current) => current.map((item, i) => i === index ? { ...item, description: event.target.value } : item))}
              />
            </Field>
          </div>
        ))}
        <ErrorState error={action.error} />
        <div className="flex justify-end">
          <Button disabled={!editable} loading={action.pending} onClick={() => void save()}>Save small edits</Button>
        </div>
      </div>
    </Panel>
  );
}

export function ArchitectureTab() {
  const { project, editable } = useProject();
  const query = useApi<{ architecture: Architecture | null }>(`/projects/${project.id}/architecture`);
  const [editing, setEditing] = useState(false);
  const [kind, setKind] = useState("system");
  const action = useAction();

  return (
    <Resource query={query}>
      {({ architecture }) => {
        const names = new Map(architecture?.data.components.map((component) => [component.key, component.name]) || []);
        const diagram = architecture?.diagrams[kind];
        return (
          <div className="space-y-5">
            <ErrorState error={action.error} />
            {!architecture ? (
              <Panel>
                <EmptyState
                  icon={Network}
                  title="No architecture yet"
                  description="Continue the analyzed RFP case to generate the architecture, or create a structured architecture manually."
                  action={editable ? <Button onClick={() => setEditing(true)}>Create architecture</Button> : undefined}
                />
              </Panel>
            ) : (
              <>
                <ServerSpecs key={architecture.version} architecture={architecture} />

                <Panel
                  title="Proposed solution"
                  description={`Architecture version ${architecture.version}`}
                  action={
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!editable}
                        loading={action.pending}
                        onClick={() => void action.run(() => post(`/projects/${project.id}/architecture/regenerate`), "Diagrams regenerated.")}
                      >
                        <RefreshCw /> Regenerate diagrams
                      </Button>
                      <Button size="sm" disabled={!editable} onClick={() => setEditing(true)}><Pencil /> Edit architecture</Button>
                    </>
                  }
                >
                  <TextBlock>{architecture.data.proposed_solution}</TextBlock>
                  <h3 className="mt-5 mb-2 text-sm font-semibold">Architecture description</h3>
                  <TextBlock>{architecture.data.architecture_description}</TextBlock>
                </Panel>

                <Panel title="Architecture diagrams">
                  {Object.keys(architecture.diagrams).length ? (
                    <Tabs
                      label="Architecture diagram types"
                      value={diagram ? kind : Object.keys(architecture.diagrams)[0]}
                      onValueChange={setKind}
                      items={Object.entries(architecture.diagrams).map(([key, value]) => ({ value: key, label: value.title }))}
                    >
                      {(() => {
                        const activeKind = diagram ? kind : Object.keys(architecture.diagrams)[0];
                        const active = architecture.diagrams[activeKind];
                        return active.available ? (
                          <div className="space-y-4">
                            <MermaidDiagram source={active.mermaid} title={active.title} filename={`${activeKind}-architecture`} />
                            <div>
                              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                <h3 className="text-sm font-semibold">Explanation</h3>
                                <DownloadButton path={`/projects/${project.id}/architecture/diagrams/${activeKind}`} filename={`${activeKind}-architecture.mmd`}>
                                  <Download /> Mermaid source
                                </DownloadButton>
                              </div>
                              <TextBlock>{active.explanation}</TextBlock>
                            </div>
                            <Disclosure title="View Mermaid source">
                              <pre className="overflow-x-auto text-xs leading-relaxed text-slate-700">{active.mermaid}</pre>
                            </Disclosure>
                          </div>
                        ) : (
                          <EmptyState icon={Network} title="No components for this view" description={active.explanation} compact />
                        );
                      })()}
                    </Tabs>
                  ) : <EmptyState icon={Network} title="No diagrams available" compact />}
                </Panel>

                <Panel title="Components" contentClassName="p-0">
                  <Table>
                    <THead><TR><TH>Component</TH><TH>Type</TH><TH>Layer</TH><TH>Description</TH></TR></THead>
                    <TBody>
                      {architecture.data.components.map((component) => (
                        <TR key={component.key}>
                          <TD className="min-w-36 font-medium text-slate-900">{component.name}</TD>
                          <TD>{humanize(component.kind)}</TD>
                          <TD>{component.layer || "—"}</TD>
                          <TD className="min-w-64">{component.description}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </Panel>

                <Panel title="Connections and integrations" contentClassName="p-0">
                  {architecture.data.connections.length ? (
                    <Table>
                      <THead><TR><TH>From</TH><TH>To</TH><TH>Relationship</TH><TH>Type</TH></TR></THead>
                      <TBody>
                        {architecture.data.connections.map((connection, index) => (
                          <TR key={index}>
                            <TD>{names.get(connection.source) || connection.source}</TD>
                            <TD>{names.get(connection.target) || connection.target}</TD>
                            <TD>{connection.label}</TD>
                            <TD>{humanize(connection.kind)}</TD>
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                  ) : <p className="p-5 text-sm text-slate-500">No connections recorded.</p>}
                </Panel>

                <Panel title="Design decisions">
                  {architecture.data.design_decisions.length ? (
                    <div className="space-y-5">
                      {architecture.data.design_decisions.map((decision, index) => (
                        <div key={index} className="border-b border-slate-100 pb-5 last:border-0 last:pb-0">
                          <h3 className="text-sm font-semibold">{decision.decision}</h3>
                          <TextBlock className="mt-1">{decision.rationale}</TextBlock>
                          {decision.alternatives.length > 0 && (
                            <div className="mt-3">
                              <p className="mb-2 text-xs font-medium text-slate-500">Alternatives considered</p>
                              <BulletList items={decision.alternatives} />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : <p className="text-sm text-slate-500">No design decisions recorded.</p>}
                </Panel>

                <div className="grid gap-5 lg:grid-cols-2">
                  {(["alternatives", "technical_risks", "limitations", "assumptions", "resolved_conflicts", "tradeoffs_requiring_approval"] as const).map((key) => (
                    <Panel key={key} title={humanize(key)}><BulletList items={architecture.data[key]} /></Panel>
                  ))}
                </div>
              </>
            )}
            {editing && <ArchitectureEditor projectId={project.id} initial={architecture?.data || null} onClose={() => setEditing(false)} />}
          </div>
        );
      }}
    </Resource>
  );
}
