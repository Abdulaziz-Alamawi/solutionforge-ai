"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Play } from "lucide-react";
import { useProject } from "./project-context";
import { refreshAll } from "@/hooks/use-api";
import { post } from "@/services/api";
import type { Workflow } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { projectUrl, uniqueId } from "@/lib/utils";

const nextTab = {
  requirements: "architecture",
  architecture: "products",
  products: "bom",
  bom: "proposal",
} as const;

const previousTab = {
  architecture: "requirements",
  products: "architecture",
  bom: "products",
  proposal: "bom",
} as const;

const stageLabel = {
  requirements: "RFP Analysis",
  architecture: "Solution Architect",
  products: "Product Research",
  bom: "Bill of Materials",
  proposal: "Proposal Generation",
} as const;

export function StageBack({ stage }: { stage: keyof typeof previousTab }) {
  const { project } = useProject();
  const router = useRouter();
  const destination = previousTab[stage];
  return (
    <Panel title="Previous stage" description="Going back keeps the saved results of later stages. A later change is warned, and the earlier results stay available.">
      <Button variant="outline" onClick={() => router.push(projectUrl(project.id, destination))}>
        <ArrowLeft /> Back to {stageLabel[destination]}
      </Button>
    </Panel>
  );
}

export function StageNext({ stage }: { stage: keyof typeof nextTab }) {
  const { project, workflows } = useProject();
  const router = useRouter();
  const action = useAction();
  const latest = workflows[0];
  const running = latest && ["queued", "running"].includes(latest.status);
  const analysisDone = latest?.mode === "analysis" && latest.status === "completed";
  const destination = nextTab[stage];

  async function startArchitect() {
    const result = await action.run(
      () => post<Workflow>(`/projects/${project.id}/continue`, { idempotency_key: uniqueId() }),
      "Solution Architect started. Review the result before moving on.",
    );
    if (result.ok) {
      refreshAll();
      router.push(projectUrl(project.id, "architecture"));
    }
  }

  if (running) return null;

  return (
    <Panel title="Next stage" description="Review, edit, and approve this stage first. The next stage does not start until you choose it.">
      <ErrorState error={action.error} />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => router.push(projectUrl(project.id, destination))}>
          Review {destination === "architecture" ? "Solution Architect" : destination === "products" ? "Product Research" : destination === "bom" ? "Bill of Materials" : "Proposal Generation"} <ArrowRight />
        </Button>
        {stage === "requirements" && analysisDone && (
          <Button loading={action.pending} onClick={() => void startArchitect()}>
            <Play /> Start Solution Architect
          </Button>
        )}
      </div>
    </Panel>
  );
}
