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
import { DocumentManager } from "@/features/documents/document-manager";
import { RequirementsTab } from "@/features/deliverables/requirements";
import { ArchitectureTab } from "@/features/deliverables/architecture";
import { ProductsTab } from "@/features/deliverables/products";
import { BOMTab } from "@/features/deliverables/bom";
import { ProposalTab } from "@/features/deliverables/proposal";
import { ProposalSend } from "@/features/deliverables/proposal-send";
import { QualityTab } from "@/features/deliverables/quality";
import { LaunchAnalysis } from "@/features/workflows/launch-analysis";
import { SectionRun } from "@/features/workflows/section-run";
import { StageBack, StageNext } from "./stage-next";
import { StageImpactNotice, StageProgress } from "./stage-progress";
import { projectUrl } from "@/lib/utils";

export const WORKSPACE_TABS = [
  { value: "requirements", label: "RFP Analysis" },
  { value: "architecture", label: "Solution Architect" },
  { value: "products", label: "Product Research" },
  { value: "bom", label: "Bill of Materials" },
  { value: "proposal", label: "Proposal Generation" },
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
  const { project, readOnlyReason, workflows, editable } = useProject();
  const router = useRouter();
  const params = useSearchParams();
  const requested = params.get("tab") || "requirements";
  const tab = WORKSPACE_TABS.some((item) => item.value === requested) ? requested : "requirements";
  const active = workflows.some((workflow) => ["queued", "running", "awaiting_approval"].includes(workflow.status));

  const content: Record<string, React.ReactNode> = {
    requirements: (
      <div className="space-y-5">
        <StageImpactNotice />
        <ProjectDocuments />
        {workflows.length === 0 && editable && <LaunchAnalysis project={project} initialMode="analysis" showEstimate={false} />}
        <SectionRun />
        <RequirementsTab includeAnalysis />
        <StageNext stage="requirements" />
      </div>
    ),
    architecture: (
      <div className="space-y-5">
        <StageImpactNotice />
        <SectionRun />
        <ArchitectureTab />
        <StageBack stage="architecture" />
        <StageNext stage="architecture" />
      </div>
    ),
    products: (
      <div className="space-y-5">
        <StageImpactNotice />
        <SectionRun />
        <ProductsTab />
        <StageBack stage="products" />
        <StageNext stage="products" />
      </div>
    ),
    bom: (
      <div className="space-y-5">
        <StageImpactNotice />
        <SectionRun />
        <BOMTab />
        <StageBack stage="bom" />
        <StageNext stage="bom" />
      </div>
    ),
    proposal: (
      <div className="space-y-5">
        <SectionRun />
        <ProposalTab />
        <QualityTab />
        <ProposalSend />
        <StageBack stage="proposal" />
      </div>
    ),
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
      <StageProgress current={tab} />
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
