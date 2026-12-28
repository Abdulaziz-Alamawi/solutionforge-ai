"use client";

import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { useProject } from "./project-context";
import { useApi } from "@/hooks/use-api";
import type { Approval, Items } from "@/types/api";
import { cn, projectUrl } from "@/lib/utils";

const stages = [
  { id: "requirements", label: "RFP Analysis" },
  { id: "architecture", label: "Solution Architect" },
  { id: "products", label: "Product Research" },
  { id: "bom", label: "Bill of Materials" },
  { id: "proposal", label: "Proposal Generation" },
];

const approvalStage: Record<string, string> = {
  requirements: "requirements",
  architecture: "architecture",
  products: "products",
  commercial: "bom",
  final_proposal: "proposal",
};

export function StageProgress({ current }: { current: string }) {
  const { project, workflows } = useProject();
  const router = useRouter();
  const approvals = useApi<Items<Approval>>(`/approvals?project_id=${encodeURIComponent(project.id)}`);
  const latest = workflows[0];
  const pending = new Set(
    (approvals.data?.items || [])
      .filter((item) => item.status === "pending_review")
      .map((item) => approvalStage[item.kind] || ""),
  );
  const completed = new Set<string>();
  if (latest && ["completed", "awaiting_approval"].includes(latest.status) && latest.mode !== "analysis") {
    completed.add("requirements");
    if (["research", "cost_planning", "commercial_review", "proposal", "quality", "validation", "final_review"].includes(latest.stage) || latest.status === "completed") {
      completed.add("architecture");
    }
    if (["cost_planning", "commercial_review", "proposal", "quality", "validation", "final_review"].includes(latest.stage) || latest.status === "completed") {
      completed.add("products");
    }
    if (["proposal", "quality", "validation", "final_review"].includes(latest.stage) || latest.status === "completed") {
      completed.add("bom");
    }
    if (latest.status === "completed") completed.add("proposal");
  } else if (latest?.mode === "analysis" && ["completed", "awaiting_approval"].includes(latest.status)) {
    if (latest.status === "completed") completed.add("requirements");
  }

  return (
    <nav aria-label="Project stages" className="mb-6 overflow-x-auto">
      <ol className="flex min-w-max gap-2">
        {stages.map((stage, index) => {
          const active = current === stage.id;
          const done = completed.has(stage.id) && !active;
          const waiting = pending.has(stage.id);
          return (
            <li key={stage.id}>
              <button
                type="button"
                onClick={() => router.push(projectUrl(project.id, stage.id), { scroll: false })}
                className={cn(
                  "flex items-center gap-2 rounded-full border px-3 py-1.5 text-left text-xs font-medium",
                  active ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-indigo-200",
                )}
              >
                <span className={cn("flex size-5 items-center justify-center rounded-full text-[11px]", active ? "bg-white text-indigo-700" : done ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600")}>
                  {done ? <Check className="size-3" /> : index + 1}
                </span>
                {stage.label}
                {waiting && <span className={cn("rounded-full px-1.5 py-0.5 text-[10px]", active ? "bg-white/20" : "bg-amber-100 text-amber-800")}>Awaiting approval</span>}
                {done && <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] text-emerald-700">Completed</span>}
                {active && !waiting && <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px]">Current</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function StageImpactNotice() {
  return (
    <p className="text-sm text-amber-800">
      A change here can affect later stages. Previous results stay saved until you approve a new revision.
    </p>
  );
}
