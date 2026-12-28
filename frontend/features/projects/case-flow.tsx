"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { useProject } from "@/features/projects/project-context";
import { refreshAll } from "@/hooks/use-api";
import { post } from "@/services/api";
import type { Workflow } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { ErrorState } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { cn, uniqueId } from "@/lib/utils";
import type { ModuleKind } from "./section-start";

const stages: { kind: ModuleKind | "send"; href: string; label: string }[] = [
  { kind: "requirements", href: "/rfp-analysis", label: "RFP" },
  { kind: "architecture", href: "/solution-architect", label: "Architecture" },
  { kind: "products", href: "/product-research", label: "Products" },
  { kind: "bom", href: "/bom", label: "Costs" },
  { kind: "proposal", href: "/proposals", label: "Proposal" },
  { kind: "send", href: "/proposals", label: "Send" },
];

const nextHref: Record<ModuleKind, string> = {
  requirements: "/solution-architect",
  architecture: "/product-research",
  products: "/bom",
  bom: "/proposals",
  proposal: "/proposals",
};

export function CaseStepper({ kind, projectId }: { kind: ModuleKind; projectId?: string }) {
  const query = projectId ? `?project=${encodeURIComponent(projectId)}` : "";
  const current = kind === "proposal" ? "proposal" : kind;
  return (
    <nav aria-label="Case stages" className="overflow-x-auto">
      <ol className="flex min-w-max items-center gap-2">
        {stages.map((stage, index) => {
          const active = stage.kind === current || (kind === "proposal" && stage.kind === "send");
          return (
            <li key={stage.label} className="flex items-center gap-2">
              {index > 0 && <span className="text-slate-300">→</span>}
              <Link
                href={`${stage.href}${query}`}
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

export function CaseEmpty({ kind }: { kind: ModuleKind }) {
  return (
    <Panel title="Start with the customer RFP" description="Upload or paste one RFP. Architecture, products, costs, and the proposal all continue from that same case.">
      <Button asChild>
        <Link href="/rfp-analysis">
          Open RFP Analysis <ArrowRight />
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
  const fullDone = latest?.mode === "full" && latest.status === "completed";
  const query = `?project=${encodeURIComponent(project.id)}`;

  async function continueCase() {
    const result = await action.run(
      () => post<Workflow>(`/projects/${project.id}/continue`, { idempotency_key: uniqueId() }),
      "Continuing this case from the analyzed RFP.",
    );
    if (result.ok) {
      refreshAll();
      router.push(`/solution-architect${query}`);
    }
  }

  if (analysisRunning) {
    return (
      <Alert>
        The customer RFP is still being analyzed. Stay on RFP Analysis until the requirements are ready.{" "}
        <Link href={`/rfp-analysis${query}`} className="font-medium underline">Open RFP Analysis</Link>
      </Alert>
    );
  }

  if (analysisWaiting) {
    return (
      <Alert tone="warning">
        Review and approve the RFP requirements before continuing this case.{" "}
        <Link href={`/rfp-analysis${query}`} className="font-medium underline">Open RFP Analysis</Link>
      </Alert>
    );
  }

  if (analysisDone) {
    return (
      <Panel
        title="Continue this case"
        description="The RFP is analyzed. Continue into architecture, product research, costs, and the proposal without uploading the RFP again."
      >
        <ErrorState error={action.error} />
        <Button loading={action.pending} onClick={() => void continueCase()}>
          Continue from analyzed RFP <ArrowRight />
        </Button>
      </Panel>
    );
  }

  if (kind !== "proposal" && (fullDone || (latest?.mode === "full" && latest.status !== "failed"))) {
    const href = `${nextHref[kind]}${query}`;
    const labels: Record<ModuleKind, string> = {
      requirements: "Open architecture",
      architecture: "Open product research",
      products: "Open costs",
      bom: "Open proposal",
      proposal: "Send proposal",
    };
    if (fullDone || latest?.mode === "full") {
      return (
        <div className="flex justify-end">
          <Button asChild variant="outline">
            <Link href={href}>{labels[kind]} <ArrowRight /></Link>
          </Button>
        </div>
      );
    }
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
