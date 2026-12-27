"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Archive, ArchiveRestore, ArrowLeft, RefreshCw } from "lucide-react";
import { refreshAll, useApi } from "@/hooks/use-api";
import { post } from "@/services/api";
import type { Project } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Alert, StatusBadge } from "@/components/ui/feedback";
import { Tabs } from "@/components/ui/tabs";
import { Resource } from "@/components/shared/resource";
import { ConfirmButton } from "@/components/shared/actions";
import { ProjectProvider, useProject } from "./project-context";
import { OverviewTab } from "./overview";
import { DocumentManager } from "@/features/documents/document-manager";
import { RequirementsTab } from "@/features/deliverables/requirements";
import { AnalysisTab } from "@/features/workflows/analysis-tab";
import { ArchitectureTab } from "@/features/deliverables/architecture";
import { ProductsTab } from "@/features/deliverables/products";
import { BOMTab } from "@/features/deliverables/bom";
import { PlanTab } from "@/features/deliverables/plan";
import { ProposalTab } from "@/features/deliverables/proposal";
import { ProjectActivityTab, QualityTab } from "@/features/deliverables/quality";
import { projectUrl } from "@/lib/utils";

export const WORKSPACE_TABS = [
  { value: "overview", label: "Overview" },
  { value: "documents", label: "Documents" },
  { value: "requirements", label: "Requirements" },
  { value: "analysis", label: "AI Analysis" },
  { value: "architecture", label: "Architecture" },
  { value: "products", label: "Products" },
  { value: "bom", label: "BOM" },
  { value: "plan", label: "Implementation Plan" },
  { value: "proposal", label: "Proposal" },
  { value: "quality", label: "QA & Validation" },
  { value: "activity", label: "Activity History" },
];

export function ProjectWorkspace({ id }: { id: string }) {
  const query = useApi<Project>(`/projects/${encodeURIComponent(id)}`);
  return (
    <Resource query={query}>
      {(project) => (
        <ProjectProvider key={project.id} project={project}>
          <WorkspaceContent />
        </ProjectProvider>
      )}
    </Resource>
  );
}

export function ProjectDocuments() {
  const { project, editable } = useProject();
  return <DocumentManager projectId={project.id} editable={editable} />;
}

function WorkspaceContent() {
  const { project, readOnlyReason, workflows } = useProject();
  const router = useRouter();
  const params = useSearchParams();
  const requested = params.get("tab") || "overview";
  const tab = WORKSPACE_TABS.some((item) => item.value === requested) ? requested : "overview";
  const active = workflows.some((workflow) => ["queued", "running", "awaiting_approval"].includes(workflow.status));

  const content: Record<string, React.ReactNode> = {
    overview: <OverviewTab />,
    documents: <ProjectDocuments />,
    requirements: <RequirementsTab includeAnalysis />,
    analysis: <AnalysisTab />,
    architecture: <ArchitectureTab />,
    products: <ProductsTab />,
    bom: <BOMTab />,
    plan: <PlanTab />,
    proposal: <ProposalTab />,
    quality: <QualityTab />,
    activity: <ProjectActivityTab />,
  };

  return (
    <>
      <Link href="/projects" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900">
        <ArrowLeft className="size-4" /> Projects
      </Link>
      <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight break-words text-slate-950">{project.name}</h1>
            <StatusBadge status={project.archived_at ? "archived" : project.status} />
          </div>
          <p className="mt-1 text-sm text-slate-500">{project.customer_name || "No customer specified"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={refreshAll}><RefreshCw /> Refresh</Button>
          <ConfirmButton
            variant="outline"
            size="sm"
            disabled={!project.archived_at && active}
            title={project.archived_at ? "Restore project?" : "Archive project?"}
            description={project.archived_at ? `Restore ${project.name} and allow further changes.` : `Archive ${project.name}? Its documents and deliverables will be retained, and you can restore it later.`}
            confirmLabel={project.archived_at ? "Restore project" : "Archive project"}
            onConfirm={() => post(`/projects/${project.id}/${project.archived_at ? "restore" : "archive"}`)}
          >
            {project.archived_at ? <ArchiveRestore /> : <Archive />}
            {project.archived_at ? "Restore" : "Archive"}
          </ConfirmButton>
        </div>
      </div>
      {readOnlyReason && !readOnlyReason.startsWith("Loading") && (
        <Alert tone="warning" className="mb-5">
          {readOnlyReason}
          {tab === "proposal" && workflows[0]?.status === "awaiting_approval" && workflows[0]?.stage === "final_review" && !project.archived_at
            ? " The proposal can still be edited during final review."
            : ""}
        </Alert>
      )}
      <Tabs
        label="Project workspace"
        value={tab}
        onValueChange={(value) => router.push(projectUrl(project.id, value), { scroll: false })}
        items={WORKSPACE_TABS}
      >
        {content[tab]}
      </Tabs>
    </>
  );
}
