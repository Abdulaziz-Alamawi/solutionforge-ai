"use client";

import { useState } from "react";
import { CalendarDays, Flag, Pencil } from "lucide-react";
import { useProject } from "@/features/projects/project-context";
import { useApi } from "@/hooks/use-api";
import type { PlanData } from "@/types/deliverables";
import type { RecordBase } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState, StatusBadge } from "@/components/ui/feedback";
import { THead, Table, TBody, TD, TH, TR  } from "@/components/ui/table";
import { Resource } from "@/components/shared/resource";
import { BulletList, Disclosure, TextBlock } from "@/components/shared/data-view";
import { PlanEditor } from "./plan-editor";

export function PlanTab() {
  const { project, editable } = useProject();
  const query = useApi<{ plan: (RecordBase & { data: PlanData }) | null }>(`/projects/${project.id}/plan`);
  const [editing, setEditing] = useState(false);

  return (
    <Resource query={query}>
      {({ plan }) => {
        if (!plan) {
          return (
            <>
              <Panel>
                <EmptyState
                  icon={CalendarDays}
                  title="No implementation plan"
                  description="Run a complete solution workflow or create an implementation plan manually."
                  action={editable ? <Button onClick={() => setEditing(true)}>Create implementation plan</Button> : undefined}
                />
              </Panel>
              {editing && <PlanEditor projectId={project.id} initial={null} onClose={() => setEditing(false)} />}
            </>
          );
        }
        const data = plan.data;
        const totalWeeks = Math.max(
          1,
          ...data.phases.map((phase) => phase.start_week + phase.duration_weeks - 1),
          ...data.milestones.map((milestone) => milestone.week),
        );
        const names = new Map(data.phases.map((phase) => [phase.key, phase.name]));
        return (
          <div className="space-y-5">
            <Panel
              title="Implementation summary"
              description={`${totalWeeks} ${totalWeeks === 1 ? "week" : "weeks"} · ${data.phases.length} phases`}
              action={<Button size="sm" disabled={!editable} onClick={() => setEditing(true)}><Pencil /> Edit plan</Button>}
            >
              <TextBlock>{data.summary}</TextBlock>
            </Panel>
            <Panel title="Project timeline">
              <div className="overflow-x-auto">
                <div className="min-w-[560px] space-y-3">
                  <div className="grid grid-cols-[180px_1fr] gap-3 text-xs text-slate-500">
                    <span>Phase</span>
                    <div className="flex justify-between"><span>Week 1</span><span>Week {totalWeeks}</span></div>
                  </div>
                  {data.phases.map((phase) => (
                    <div key={phase.key} className="grid grid-cols-[180px_1fr] items-center gap-3">
                      <span className="truncate text-sm font-medium text-slate-700" title={phase.name}>{phase.name}</span>
                      <div className="relative h-8 rounded-md bg-slate-100">
                        <div
                          className="absolute inset-y-1 rounded bg-indigo-500"
                          style={{
                            left: `${((phase.start_week - 1) / totalWeeks) * 100}%`,
                            width: `${(phase.duration_weeks / totalWeeks) * 100}%`,
                          }}
                          title={`${phase.name}: week ${phase.start_week}, ${phase.duration_weeks} weeks`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </Panel>

            <Panel title="Phases and deliverables">
              <div className="space-y-3">
                {data.phases.map((phase, index) => (
                  <Disclosure
                    key={phase.key}
                    defaultOpen={index === 0}
                    title={`${phase.name} — weeks ${phase.start_week}–${phase.start_week + phase.duration_weeks - 1}`}
                  >
                    <div className="space-y-4">
                      <p className="text-sm text-slate-600">
                        <span className="font-medium">Dependencies: </span>
                        {phase.dependencies.length ? phase.dependencies.map((key) => names.get(key) || key).join(", ") : "None"}
                      </p>
                      <div className="grid gap-5 md:grid-cols-3">
                        <div><h3 className="mb-2 text-sm font-semibold">Activities</h3><BulletList items={phase.activities} /></div>
                        <div><h3 className="mb-2 text-sm font-semibold">Deliverables</h3><BulletList items={phase.deliverables} /></div>
                        <div><h3 className="mb-2 text-sm font-semibold">Resources</h3><BulletList items={phase.resources} /></div>
                      </div>
                    </div>
                  </Disclosure>
                ))}
              </div>
            </Panel>

            <Panel title="Milestones">
              {data.milestones.length ? (
                <ol className="space-y-4">
                  {[...data.milestones].sort((a, b) => a.week - b.week).map((milestone, index) => (
                    <li key={index} className="flex gap-3">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600"><Flag className="size-4" /></span>
                      <div>
                        <p className="text-xs font-medium text-indigo-600">Week {milestone.week}</p>
                        <h3 className="text-sm font-semibold">{milestone.name}</h3>
                        <p className="mt-1 text-sm text-slate-600">{milestone.description}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : <p className="text-sm text-slate-500">No milestones recorded.</p>}
            </Panel>

            <Panel title="Risks and mitigation" contentClassName="p-0">
              {data.risks.length ? (
                <Table>
                  <THead><TR><TH>Risk</TH><TH>Impact</TH><TH>Mitigation</TH></TR></THead>
                  <TBody>
                    {data.risks.map((risk, index) => (
                      <TR key={index}><TD>{risk.risk}</TD><TD><StatusBadge status={risk.impact} /></TD><TD>{risk.mitigation}</TD></TR>
                    ))}
                  </TBody>
                </Table>
              ) : <p className="p-5 text-sm text-slate-500">No risks recorded.</p>}
            </Panel>
            <div className="grid gap-5 lg:grid-cols-2">
              <Panel title="Resources"><BulletList items={data.resources} /></Panel>
              <Panel title="Assumptions"><BulletList items={data.assumptions} /></Panel>
            </div>
            {editing && <PlanEditor projectId={project.id} initial={data} onClose={() => setEditing(false)} />}
          </div>
        );
      }}
    </Resource>
  );
}
