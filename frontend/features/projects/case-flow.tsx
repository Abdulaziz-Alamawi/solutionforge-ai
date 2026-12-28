"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { useProject } from "@/features/projects/project-context";
import { refreshAll } from "@/hooks/use-api";
import { post } from "@/services/api";
import type { Project, Workflow } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { ErrorState } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { cn, uniqueId } from "@/lib/utils";
import { rememberCase } from "@/lib/case";
import type { ModuleKind } from "./section-start";

const stages: { kind: ModuleKind; href: string; label: string }[] = [
  { kind: "requirements", href: "/rfp-analysis", label: "1. RFP" },
  { kind: "architecture", href: "/solution-architect", label: "2. Architecture" },
  { kind: "products", href: "/product-research", label: "3. Products" },
  { kind: "bom", href: "/bom", label: "4. Costs" },
  { kind: "proposal", href: "/proposals", label: "5. Proposal" },
];

const nextStep: Record<ModuleKind, { href: string; label: string } | null> = {
  requirements: { href: "/solution-architect", label: "Go to Solution Architect" },
  architecture: { href: "/product-research", label: "Go to Product Research" },
  products: { href: "/bom", label: "Go to Bill of Materials" },
  bom: { href: "/proposals", label: "Go to Proposal" },
  proposal: null,
};

export function CaseStepper({ kind, projectId }: { kind: ModuleKind; projectId?: string }) {
  const query = projectId ? `?project=${encodeURIComponent(projectId)}` : "";
  return (
    <nav aria-label="Case stages" className="overflow-x-auto">
      <ol className="flex min-w-max items-center gap-2">
        {stages.map((stage, index) => {
          const active = stage.kind === kind;
          return (
            <li key={stage.label} className="flex items-center gap-2">
              {index > 0 && <span className="text-slate-300">→</span>}
              <Link
                href={`${stage.href}${query}`}
                onClick={() => projectId && rememberCase(projectId)}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium",
                  active ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                )}
              >
                {stage.label}
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function CasePicker({
  kind,
  projects,
}: {
  kind: ModuleKind;
  projects: Project[];
}) {
  const open = projects.filter((project) => !project.archived_at);
  return (
    <Panel title="Choose a case" description="Each case stays separate. Start from the customer RFP, then continue that same case.">
      <div className="space-y-4">
        <Button asChild>
          <Link href="/rfp-analysis?new=1">Start a new case <ArrowRight /></Link>
        </Button>
        {open.length > 0 && (
          <ul className="divide-y divide-slate-100">
            {open.map((project) => (
              <li key={project.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium text-slate-900">{project.name}</p>
                  <p className="mt-1 text-xs text-slate-500">{project.customer_name || "Customer not set"}</p>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link
                    href={`${stages.find((stage) => stage.kind === kind)?.href || "/rfp-analysis"}?project=${encodeURIComponent(project.id)}`}
                    onClick={() => rememberCase(project.id)}
                  >
                    Open this case
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}

export function CaseEmpty({ kind }: { kind: ModuleKind }) {
  return (
    <Panel title="Start with the customer RFP" description="Upload or paste one RFP. Architecture, products, costs, and the proposal all continue from that same case.">
      <Button asChild>
        <Link href="/rfp-analysis?new=1">
          Start a new case <ArrowRight />
        </Link>
      </Button>
      {kind !== "requirements" && (
        <p className="mt-3 text-sm text-slate-500">This page shows the current case after the RFP is analyzed.</p>
      )}
    </Panel>
  );
}

function latestWorkflow(workflows: Workflow[]) {
  return workflows[0];
}

export function CaseContinue({ kind }: { kind: ModuleKind }) {
  const { project, workflows } = useProject();
  const router = useRouter();
  const action = useAction();
  const latest = latestWorkflow(workflows);
  const analysisDone = latest?.mode === "analysis" && latest.status === "completed";
  const analysisWaiting = latest?.mode === "analysis" && latest.status === "awaiting_approval";
  const analysisRunning = latest?.mode === "analysis" && ["queued", "running"].includes(latest.status);
  const query = `?project=${encodeURIComponent(project.id)}`;
  const next = nextStep[kind];

  async function goToArchitect() {
    rememberCase(project.id);
    if (analysisDone) {
      const result = await action.run(
        () => post<Workflow>(`/projects/${project.id}/continue`, { idempotency_key: uniqueId() }),
        "Continuing this case from the analyzed RFP.",
      );
      if (!result.ok) return;
      refreshAll();
    }
    router.push(`/solution-architect${query}`);
  }

  if (analysisRunning) {
    return (
      <Alert>
        The customer RFP is still being analyzed. Stay on this page until the requirements are ready.
      </Alert>
    );
  }

  if (analysisWaiting) {
    return (
      <Alert tone="warning">
        Review and approve the extracted requirements, then go to Solution Architect.
      </Alert>
    );
  }

  if (kind === "requirements" && (analysisDone || latest?.mode === "full")) {
    return (
      <Panel
        title="Requirements are ready"
        description="Review the extracted requirements, then continue this same case."
      >
        <ErrorState error={action.error} />
        <Button loading={action.pending} onClick={() => void goToArchitect()}>
          Go to Solution Architect <ArrowRight />
        </Button>
      </Panel>
    );
  }

  if (next && latest?.mode === "full") {
    return (
      <div className="flex justify-end">
        <Button asChild>
          <Link href={`${next.href}${query}`} onClick={() => rememberCase(project.id)}>
            {next.label} <ArrowRight />
          </Link>
        </Button>
      </div>
    );
  }

  if (kind !== "requirements" && !latest) {
    return (
      <Alert>
        Analyze the customer RFP first. This page uses that same case.{" "}
        <Link href={`/rfp-analysis${query}`} className="font-medium underline">Open RFP Analysis</Link>
      </Alert>
    );
  }

  return null;
}
