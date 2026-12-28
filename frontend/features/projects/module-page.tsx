"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { useAllProjects } from "@/hooks/use-projects";
import { useApi } from "@/hooks/use-api";
import type { Project } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/form";
import { Alert, StatusBadge } from "@/components/ui/feedback";
import { PageHeader, Resource } from "@/components/shared/resource";
import { ProjectProvider, useProject } from "./project-context";
import { RequirementsTab } from "@/features/deliverables/requirements";
import { ArchitectureTab } from "@/features/deliverables/architecture";
import { ProductsTab } from "@/features/deliverables/products";
import { BOMTab } from "@/features/deliverables/bom";
import { ProposalTab } from "@/features/deliverables/proposal";
import { LaunchAnalysis } from "@/features/workflows/launch-analysis";
import { SectionStart, type ModuleKind } from "./section-start";
import { projectUrl } from "@/lib/utils";

export type { ModuleKind };

const modules: Record<ModuleKind, { title: string; description: string }> = {
  requirements: {
    title: "RFP Analysis",
    description: "Paste an RFP or upload the document, then review extracted requirements, sources, and gaps.",
  },
  architecture: {
    title: "Solution Architect",
    description: "Describe the solution to design, then review the architecture, components, and diagrams.",
  },
  products: {
    title: "Product Research",
    description: "Ask a product or technology question, then compare recommendations and supporting evidence.",
  },
  bom: {
    title: "Bill of Materials",
    description: "Describe what needs a cost estimate, then review quantities, pricing evidence, and totals.",
  },
  proposal: {
    title: "Proposals",
    description: "Describe what the proposal should cover, then edit, review, and export the draft.",
  },
};

export function ModulePage({ kind }: { kind: ModuleKind }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const projects = useAllProjects(true);
  const requested = params.get("project");
  const config = modules[kind];

  return (
    <>
      <PageHeader title={config.title} description={config.description} />
      <Resource query={projects}>
        {(items) => {
          const selected = requested || "";
          return (
            <div className="space-y-5">
              <SectionStart
                kind={kind}
                projects={items}
                onStarted={(projectId) => router.push(`?project=${encodeURIComponent(projectId)}`, { scroll: false })}
              />
              {items.length > 0 && (
                <Panel contentClassName="p-4">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                    <Field label="Previous work" className="w-full sm:max-w-md">
                      <Select
                        value={selected}
                        onChange={(event) => {
                          const value = event.target.value;
                          router.push(value ? `${pathname}?project=${encodeURIComponent(value)}` : pathname, { scroll: false });
                        }}
                      >
                        <option value="">Choose previous work</option>
                        {selected && !items.some((project) => project.id === selected) && <option value={selected}>Requested project</option>}
                        {items.map((project) => (
                          <option key={project.id} value={project.id}>
                            {project.name}{project.customer_name ? ` — ${project.customer_name}` : ""}{project.archived_at ? " (archived)" : ""}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    {selected && (
                      <Button asChild variant="outline">
                        <Link href={projectUrl(selected, kind)}>Open project workspace <ArrowUpRight /></Link>
                      </Button>
                    )}
                  </div>
                </Panel>
              )}
              {selected ? <SelectedProject key={selected} id={selected} kind={kind} /> : null}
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
