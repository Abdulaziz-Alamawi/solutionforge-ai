"use client";

import * as React from "react";
import { useApi } from "@/hooks/use-api";
import type { Items, Project, Trial, Workflow } from "@/types/api";

export const ACTIVE_WORKFLOW_STATUSES = ["queued", "running", "awaiting_approval"];

export function isActiveWorkflow(workflow?: Workflow | null) {
  return Boolean(workflow && ACTIVE_WORKFLOW_STATUSES.includes(workflow.status));
}

interface ProjectContextValue {
  project: Project;
  workflows: Workflow[];
  editable: boolean;
  proposalEditable: boolean;
  readOnlyReason: string | null;
}

const ProjectContext = React.createContext<ProjectContextValue | null>(null);

export function ProjectProvider({ project, children }: { project: Project; children: React.ReactNode }) {
  const [polling, setPolling] = React.useState(["queued", "running"].includes(project.status));
  const workflows = useApi<Items<Workflow>>(`/projects/${project.id}/workflows`, polling ? 4000 : 15000);
  const trial = useApi<Trial>("/trial/status");
  const list = workflows.data?.items;
  const latest = list?.[0];

  const [previousLatest, setPreviousLatest] = React.useState(latest);
  if (previousLatest !== latest) {
    setPreviousLatest(latest);
    setPolling(Boolean(latest && ["queued", "running"].includes(latest.status)));
  }

  const previous = React.useRef<string | null>(null);
  React.useEffect(() => {
    const signature = latest ? `${latest.id}:${latest.status}:${latest.stage}` : workflows.data ? "none" : null;
    if (signature === null) return;
    if (previous.current !== null && previous.current !== signature) {
      window.dispatchEvent(new CustomEvent("solutionforge:refresh"));
    }
    previous.current = signature;
  }, [latest, workflows.data]);

  const active = list?.some(isActiveWorkflow) || false;
  let reason: string | null = null;
  if (project.archived_at) reason = "This project is archived. Restore it to make changes.";
  else if (trial.data && trial.data.status !== "active") reason = "Your trial is not active. Contact an administrator to continue editing.";
  else if (active) reason = "This project has an active workflow. Finish or cancel it before editing the project.";
  else if (!list) reason = workflows.error ? "Workflow status could not be loaded. Refresh the page before editing." : "Loading workflow status…";

  const finalReview = Boolean(latest && latest.status === "awaiting_approval" && latest.stage === "final_review");
  const proposalEditable =
    !reason || (finalReview && !project.archived_at && (!trial.data || trial.data.status === "active"));

  return (
    <ProjectContext.Provider
      value={{
        project,
        workflows: list || [],
        editable: !reason,
        proposalEditable,
        readOnlyReason: reason,
      }}
    >
      {children}
    </ProjectContext.Provider>
  );
}

export function useProject() {
  const context = React.useContext(ProjectContext);
  if (!context) throw new Error("useProject requires a ProjectProvider.");
  return context;
}
