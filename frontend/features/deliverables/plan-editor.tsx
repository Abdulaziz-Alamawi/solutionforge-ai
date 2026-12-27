"use client";

import { useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { PlanData } from "@/types/deliverables";
import { put } from "@/services/api";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { Alert } from "@/components/ui/feedback";
import { ErrorState } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { ListTextField } from "@/features/projects/project-fields";

const emptyPlan: PlanData = { summary: "", phases: [], milestones: [], resources: [], risks: [], assumptions: [] };

export function PlanEditor({ projectId, initial, onClose }: { projectId: string; initial: PlanData | null; onClose: () => void }) {
  const [data, setData] = useState<PlanData>(() => structuredClone(initial || emptyPlan));
  const action = useAction();
  const change = (changes: Partial<PlanData>) => setData((current) => ({ ...current, ...changes }));

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!data.phases.length) {
      action.setError(new Error("Add at least one implementation phase."));
      return;
    }
    const result = await action.run(() => put(`/projects/${projectId}/plan`, data), "Implementation plan saved.");
    if (result.ok) onClose();
  }

  function addPhase() {
    let index = data.phases.length + 1;
    while (data.phases.some((phase) => phase.key === `phase_${index}`)) index++;
    const start = data.phases.reduce((end, phase) => Math.max(end, phase.start_week + phase.duration_weeks), 1);
    change({
      phases: [...data.phases, {
        key: `phase_${index}`, name: "", start_week: start, duration_weeks: 1,
        dependencies: [], activities: [], deliverables: [], resources: [],
      }],
    });
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !action.pending) onClose(); }} title={initial ? "Edit implementation plan" : "Create implementation plan"} description="Define phases, dependencies, milestones, and delivery risks." className="max-w-4xl">
      <form onSubmit={save} className="space-y-6">
        <Field label="Summary"><Textarea required value={data.summary} onChange={(e) => change({ summary: e.target.value })} /></Field>
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Phases</h3>
            <Button size="sm" variant="outline" onClick={addPhase}><Plus /> Add phase</Button>
          </div>
          {data.phases.map((phase, index) => {
            const update = (changes: Partial<typeof phase>) => change({ phases: data.phases.map((item, i) => i === index ? { ...item, ...changes } : item) });
            return (
              <fieldset key={phase.key} className="space-y-3 rounded-lg border border-slate-200 p-4">
                <legend className="px-1 text-xs font-medium text-slate-500">Phase {index + 1}</legend>
                <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
                  <Field label="Name"><Input required value={phase.name} onChange={(e) => update({ name: e.target.value })} /></Field>
                  <Field label="Start week"><Input type="number" required min={1} step={1} value={phase.start_week} onChange={(e) => update({ start_week: Number(e.target.value) })} /></Field>
                  <Field label="Duration (weeks)"><Input type="number" required min={1} step={1} value={phase.duration_weeks} onChange={(e) => update({ duration_weeks: Number(e.target.value) })} /></Field>
                </div>
                {data.phases.length > 1 && (
                  <fieldset>
                    <legend className="mb-2 text-sm font-medium">Dependencies</legend>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {data.phases.filter((other) => other.key !== phase.key).map((other) => (
                        <Checkbox
                          key={other.key}
                          label={other.name || other.key}
                          checked={phase.dependencies.includes(other.key)}
                          onCheckedChange={(checked) => update({
                            dependencies: checked ? [...phase.dependencies, other.key] : phase.dependencies.filter((key) => key !== other.key),
                          })}
                        />
                      ))}
                    </div>
                  </fieldset>
                )}
                <div className="grid gap-3 sm:grid-cols-3">
                  <ListTextField label="Activities" rows={3} value={phase.activities} onChange={(activities) => update({ activities })} />
                  <ListTextField label="Deliverables" rows={3} value={phase.deliverables} onChange={(deliverables) => update({ deliverables })} />
                  <ListTextField label="Resources" rows={3} value={phase.resources} onChange={(resources) => update({ resources })} />
                </div>
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => change({
                      phases: data.phases.filter((_, i) => i !== index).map((other) => ({
                        ...other, dependencies: other.dependencies.filter((key) => key !== phase.key),
                      })),
                    })}
                  >
                    <Trash2 /> Remove phase
                  </Button>
                </div>
              </fieldset>
            );
          })}
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Milestones</h3>
            <Button size="sm" variant="outline" onClick={() => change({ milestones: [...data.milestones, { name: "", week: 1, description: "" }] })}><Plus /> Add milestone</Button>
          </div>
          {data.milestones.map((milestone, index) => {
            const update = (changes: Partial<typeof milestone>) => change({ milestones: data.milestones.map((item, i) => i === index ? { ...item, ...changes } : item) });
            return (
              <div key={index} className="grid gap-3 rounded-lg border border-slate-200 p-4 sm:grid-cols-[2fr_1fr]">
                <Field label="Milestone"><Input required maxLength={300} value={milestone.name} onChange={(e) => update({ name: e.target.value })} /></Field>
                <Field label="Week"><Input type="number" required step={1} value={milestone.week} onChange={(e) => update({ week: Number(e.target.value) })} /></Field>
                <Field label="Description" className="sm:col-span-2"><Textarea rows={2} value={milestone.description} onChange={(e) => update({ description: e.target.value })} /></Field>
                <Button className="justify-self-end sm:col-span-2" size="sm" variant="ghost" onClick={() => change({ milestones: data.milestones.filter((_, i) => i !== index) })}><Trash2 /> Remove milestone</Button>
              </div>
            );
          })}
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Risks</h3>
            <Button size="sm" variant="outline" onClick={() => change({ risks: [...data.risks, { risk: "", impact: "medium", mitigation: "" }] })}><Plus /> Add risk</Button>
          </div>
          {data.risks.map((risk, index) => {
            const update = (changes: Partial<typeof risk>) => change({ risks: data.risks.map((item, i) => i === index ? { ...item, ...changes } : item) });
            return (
              <div key={index} className="grid gap-3 rounded-lg border border-slate-200 p-4 sm:grid-cols-[2fr_1fr]">
                <Field label="Risk"><Input required value={risk.risk} onChange={(e) => update({ risk: e.target.value })} /></Field>
                <Field label="Impact">
                  <Select value={risk.impact} onChange={(e) => update({ impact: e.target.value as typeof risk.impact })}>
                    <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
                  </Select>
                </Field>
                <Field label="Mitigation" className="sm:col-span-2"><Textarea rows={2} value={risk.mitigation} onChange={(e) => update({ mitigation: e.target.value })} /></Field>
                <Button className="justify-self-end sm:col-span-2" size="sm" variant="ghost" onClick={() => change({ risks: data.risks.filter((_, i) => i !== index) })}><Trash2 /> Remove risk</Button>
              </div>
            );
          })}
        </section>

        <div className="grid gap-4 sm:grid-cols-2">
          <ListTextField label="Overall resources" value={data.resources} onChange={(resources) => change({ resources })} />
          <ListTextField label="Assumptions" value={data.assumptions} onChange={(assumptions) => change({ assumptions })} />
        </div>
        <Alert tone="warning">Saving changes marks existing deliverables as requiring a new review.</Alert>
        <ErrorState error={action.error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={action.pending} onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={action.pending}>Save plan</Button>
        </div>
      </form>
    </Dialog>
  );
}
