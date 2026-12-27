"use client";

import { useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { ArchitectureData } from "@/types/deliverables";
import { put } from "@/services/api";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Alert } from "@/components/ui/feedback";
import { ErrorState } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { ListTextField } from "@/features/projects/project-fields";
import { humanize } from "@/lib/utils";

const emptyArchitecture: ArchitectureData = {
  proposed_solution: "",
  architecture_description: "",
  components: [],
  connections: [],
  design_decisions: [],
  alternatives: [],
  technical_risks: [],
  limitations: [],
  assumptions: [],
  resolved_conflicts: [],
  tradeoffs_requiring_approval: [],
};

const componentKinds = ["infrastructure", "storage", "network", "cloud", "application", "security", "data", "external"];
const listFields = ["alternatives", "technical_risks", "limitations", "assumptions", "resolved_conflicts", "tradeoffs_requiring_approval"] as const;

export function ArchitectureEditor({ projectId, initial, onClose }: { projectId: string; initial: ArchitectureData | null; onClose: () => void }) {
  const [data, setData] = useState<ArchitectureData>(() => structuredClone(initial || emptyArchitecture));
  const action = useAction();
  const change = (changes: Partial<ArchitectureData>) => setData((current) => ({ ...current, ...changes }));

  async function save(event: FormEvent) {
    event.preventDefault();
    const keys = data.components.map((component) => component.key.trim());
    if (!keys.length || keys.some((key) => !key) || new Set(keys).size !== keys.length) {
      action.setError(new Error("Add at least one component and give every component a unique identifier."));
      return;
    }
    const result = await action.run(() => put(`/projects/${projectId}/architecture`, data), "Architecture saved and diagrams regenerated.");
    if (result.ok) onClose();
  }

  function addComponent() {
    let index = data.components.length + 1;
    while (data.components.some((component) => component.key === `component_${index}`)) index++;
    change({ components: [...data.components, { key: `component_${index}`, name: "", kind: "application", layer: "", description: "" }] });
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !action.pending) onClose(); }} title={initial ? "Edit architecture" : "Create architecture"} description="Saving creates a new architecture version and regenerates its diagrams." className="max-w-4xl">
      <form onSubmit={save} className="space-y-6">
        <Field label="Proposed solution">
          <Textarea required value={data.proposed_solution} onChange={(e) => change({ proposed_solution: e.target.value })} />
        </Field>
        <Field label="Architecture description">
          <Textarea required rows={5} value={data.architecture_description} onChange={(e) => change({ architecture_description: e.target.value })} />
        </Field>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Components</h3>
            <Button size="sm" variant="outline" onClick={addComponent}><Plus /> Add component</Button>
          </div>
          {data.components.map((component, index) => {
            const update = (changes: Partial<typeof component>) => change({
              components: data.components.map((item, i) => i === index ? { ...item, ...changes } : item),
            });
            return (
              <fieldset key={index} className="rounded-lg border border-slate-200 p-4">
                <legend className="px-1 text-xs font-medium text-slate-500">Component {index + 1}</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Name"><Input required value={component.name} onChange={(e) => update({ name: e.target.value })} /></Field>
                  <Field label="Identifier">
                    <Input
                      required
                      value={component.key}
                      onChange={(e) => {
                        const old = component.key;
                        const key = e.target.value;
                        change({
                          components: data.components.map((item, i) => i === index ? { ...item, key } : item),
                          connections: data.connections.map((connection) => ({
                            ...connection,
                            source: connection.source === old ? key : connection.source,
                            target: connection.target === old ? key : connection.target,
                          })),
                        });
                      }}
                    />
                  </Field>
                  <Field label="Type">
                    <Select value={component.kind} onChange={(e) => update({ kind: e.target.value })}>
                      {componentKinds.map((kind) => <option key={kind} value={kind}>{humanize(kind)}</option>)}
                    </Select>
                  </Field>
                  <Field label="Layer"><Input value={component.layer} onChange={(e) => update({ layer: e.target.value })} /></Field>
                  <Field label="Description" className="sm:col-span-2">
                    <Textarea rows={2} value={component.description} onChange={(e) => update({ description: e.target.value })} />
                  </Field>
                </div>
                <div className="mt-3 flex justify-end">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => change({
                      components: data.components.filter((_, i) => i !== index),
                      connections: data.connections.filter((connection) => connection.source !== component.key && connection.target !== component.key),
                    })}
                  >
                    <Trash2 /> Remove component and its connections
                  </Button>
                </div>
              </fieldset>
            );
          })}
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Connections</h3>
            <Button
              size="sm"
              variant="outline"
              disabled={!data.components.length}
              onClick={() => change({ connections: [...data.connections, { source: data.components[0].key, target: data.components[1]?.key || data.components[0].key, label: "", kind: "connection" }] })}
            >
              <Plus /> Add connection
            </Button>
          </div>
          {data.connections.map((connection, index) => {
            const update = (changes: Partial<typeof connection>) => change({
              connections: data.connections.map((item, i) => i === index ? { ...item, ...changes } : item),
            });
            return (
              <div key={index} className="grid items-end gap-3 rounded-lg border border-slate-200 p-4 sm:grid-cols-2">
                <Field label="From">
                  <Select value={connection.source} onChange={(e) => update({ source: e.target.value })}>
                    {data.components.map((component) => <option key={component.key} value={component.key}>{component.name || component.key}</option>)}
                  </Select>
                </Field>
                <Field label="To">
                  <Select value={connection.target} onChange={(e) => update({ target: e.target.value })}>
                    {data.components.map((component) => <option key={component.key} value={component.key}>{component.name || component.key}</option>)}
                  </Select>
                </Field>
                <Field label="Label"><Input value={connection.label} onChange={(e) => update({ label: e.target.value })} /></Field>
                <Field label="Connection type">
                  <Select value={connection.kind} onChange={(e) => update({ kind: e.target.value })}>
                    <option value="connection">Connection</option>
                    <option value="data_flow">Data flow</option>
                    <option value="integration">Integration</option>
                  </Select>
                </Field>
                <Button className="justify-self-end sm:col-span-2" size="sm" variant="ghost" onClick={() => change({ connections: data.connections.filter((_, i) => i !== index) })}>
                  <Trash2 /> Remove connection
                </Button>
              </div>
            );
          })}
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Design decisions</h3>
            <Button size="sm" variant="outline" onClick={() => change({ design_decisions: [...data.design_decisions, { decision: "", rationale: "", alternatives: [] }] })}>
              <Plus /> Add decision
            </Button>
          </div>
          {data.design_decisions.map((decision, index) => {
            const update = (changes: Partial<typeof decision>) => change({
              design_decisions: data.design_decisions.map((item, i) => i === index ? { ...item, ...changes } : item),
            });
            return (
              <div key={index} className="space-y-3 rounded-lg border border-slate-200 p-4">
                <Field label="Decision"><Input required value={decision.decision} onChange={(e) => update({ decision: e.target.value })} /></Field>
                <Field label="Rationale"><Textarea rows={2} value={decision.rationale} onChange={(e) => update({ rationale: e.target.value })} /></Field>
                <ListTextField label="Alternatives" rows={2} value={decision.alternatives} onChange={(alternatives) => update({ alternatives })} />
                <Button size="sm" variant="ghost" onClick={() => change({ design_decisions: data.design_decisions.filter((_, i) => i !== index) })}><Trash2 /> Remove decision</Button>
              </div>
            );
          })}
        </section>

        <div className="grid gap-4 sm:grid-cols-2">
          {listFields.map((key) => (
            <ListTextField key={key} label={humanize(key)} value={data[key]} onChange={(value) => change({ [key]: value })} rows={3} />
          ))}
        </div>
        <Alert tone="warning">Changing the architecture marks existing deliverables as requiring a new review.</Alert>
        <ErrorState error={action.error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={action.pending}>Cancel</Button>
          <Button type="submit" loading={action.pending}>Save architecture</Button>
        </div>
      </form>
    </Dialog>
  );
}
