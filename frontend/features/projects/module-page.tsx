"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowUpRight, FolderKanban, Plus } from "lucide-react";
import { useAllProjects } from "@/hooks/use-projects";
import { useApi } from "@/hooks/use-api";
import type { Project } from "@/types/api";
import { Card, Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/form";
import { Alert, EmptyState, StatusBadge } from "@/components/ui/feedback";
import { PageHeader, Resource } from "@/components/shared/resource";
import { ProjectProvider, useProject } from "./project-context";
import { RequirementsTab } from "@/features/deliverables/requirements";
import { ArchitectureTab } from "@/features/deliverables/architecture";
import { ProductsTab } from "@/features/deliverables/products";
import { BOMTab } from "@/features/deliverables/bom";
import { ProposalTab } from "@/features/deliverables/proposal";
import { LaunchAnalysis } from "@/features/workflows/launch-analysis";
import { projectUrl } from "@/lib/utils";

export type ModuleKind = "requirements" | "architecture" | "products" | "bom" | "proposal";

const modules: Record<ModuleKind, { title: string; description: string }> = {
  requirements: {
    title: "RFP Analysis",
    description: "Extract customer requirements, trace their sources, and identify missing information and contradictions.",
  },
  architecture: {
    title: "Solution Architect",
    description: "Review and refine solution designs, component relationships, and architecture diagrams.",
  },
  products: {
    title: "Product Research",
    description: "Compare recommended products and inspect the evidence supporting each recommendation.",
  },
  bom: {
    title: "Bill of Materials",
    description: "Manage quantities, pricing evidence, and cost estimates for each project.",
  },
  proposal: {
    title: "Proposals",
    description: "Edit, review, and export technical proposals and their version history.",
  },
};

export function ModulePage({ kind }: { kind: ModuleKind }) {
  const params = useSearchParams();
  const router = useRouter();
  const projects = useAllProjects(true);
  const requested = params.get("project");
  const config = modules[kind];

  return (
    <>
      <PageHeader
        title={config.title}
        description={config.description}
        actions={<Button asChild variant="outline"><Link href="/new-solution"><Plus /> New solution</Link></Button>}
      />
      <Resource query={projects}>
        {(items) => {
          const selected = requested || items.find((project) => !project.archived_at)?.id || items[0]?.id;
          if (!selected) {
            return (
              <Card>
                <EmptyState
                  icon={FolderKanban}
                  title="No projects available"
                  description="Create a project to begin working on this type of deliverable."
                  action={<Button asChild><Link href="/new-solution"><Plus /> New solution</Link></Button>}
                />
              </Card>
            );
          }
          return (
            <div className="space-y-5">
              <Panel contentClassName="p-4">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                  <Field label="Project" className="w-full sm:max-w-md">
                    <Select
                      value={selected}
                      onChange={(event) => router.push(`?project=${encodeURIComponent(event.target.value)}`, { scroll: false })}
                    >
                      {!items.some((project) => project.id === selected) && <option value={selected}>Requested project</option>}
                      {items.map((project) => (
                        <option key={project.id} value={project.id}>
                          {project.name}{project.customer_name ? ` — ${project.customer_name}` : ""}{project.archived_at ? " (archived)" : ""}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Button asChild variant="outline">
                    <Link href={projectUrl(selected, kind)}>Open project workspace <ArrowUpRight /></Link>
                  </Button>
                </div>
              </Panel>
              <SelectedProject key={selected} id={selected} kind={kind} />
            </div>
          );
        }}
      </Resource>
    </>
  );
}

function SelectedProject({ id, kind }: { id: string; kind: ModuleKind }) {
  const project = useApi<Project>(`/projects/${encodeURIComponent(id)}`);
  return (
    <Resource query={project}>
      {(data) => (
        <ProjectProvider project={data}>
          <ModuleContent kind={kind} />
        </ProjectProvider>
      )}
    </Resource>
  );
}

function ModuleContent({ kind }: { kind: ModuleKind }) {
  const { project, readOnlyReason, workflows } = useProject();
  const router = useRouter();
  const active = workflows.some((workflow) => ["queued", "running", "awaiting_approval"].includes(workflow.status));
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 text-sm text-slate-500">
        Project status <StatusBadge status={project.archived_at ? "archived" : project.status} />
      </div>
      {readOnlyReason && !readOnlyReason.startsWith("Loading") && <Alert tone="warning">{readOnlyReason}</Alert>}
      {kind === "requirements" && <RequirementsTab includeAnalysis />}
      {kind === "architecture" && <ArchitectureTab />}
      {kind === "products" && <ProductsTab />}
      {kind === "bom" && <BOMTab />}
      {kind === "proposal" && <ProposalTab />}
      {kind === "requirements" && !active && !project.archived_at && (
        <LaunchAnalysis
          project={project}
          initialMode="analysis"
          onStarted={() => router.push(projectUrl(project.id, "analysis"))}
        />
      )}
    </div>
  );
}
