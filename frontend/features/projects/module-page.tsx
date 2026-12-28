"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAllProjects } from "@/hooks/use-projects";
import { useApi } from "@/hooks/use-api";
import type { Project } from "@/types/api";
import { Alert } from "@/components/ui/feedback";
import { PageHeader, Resource } from "@/components/shared/resource";
import { ProjectProvider, useProject } from "./project-context";
import { RequirementsTab } from "@/features/deliverables/requirements";
import { ArchitectureTab } from "@/features/deliverables/architecture";
import { ProductsTab } from "@/features/deliverables/products";
import { BOMTab } from "@/features/deliverables/bom";
import { ProposalTab } from "@/features/deliverables/proposal";
import { ProposalSend } from "@/features/deliverables/proposal-send";
import { SectionRun } from "@/features/workflows/section-run";
import { SectionStart, type ModuleKind } from "./section-start";
import { CaseContinue, CaseEmpty, CasePicker, CaseStepper } from "./case-flow";
import { currentCase, rememberCase } from "@/lib/case";

export type { ModuleKind };

const modules: Record<ModuleKind, { title: string; description: string }> = {
  requirements: {
    title: "RFP Analysis",
    description: "Upload or paste one customer RFP. After the requirements are extracted, continue this same case.",
  },
  architecture: {
    title: "Solution Architect",
    description: "Review the suggested server specifications and make any small edits before product research.",
  },
  products: {
    title: "Product Research",
    description: "Choose vendor options for this case, such as Dell, HPE, or Lenovo when they are recommended.",
  },
  bom: {
    title: "Bill of Materials",
    description: "Review quantities and prices for the products chosen in this case.",
  },
  proposal: {
    title: "Proposals",
    description: "Edit the customer details, print the proposal, and keep it saved here.",
  },
};

export function ModulePage({ kind }: { kind: ModuleKind }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const projects = useAllProjects(true);
  const requested = params.get("project");
  const startingNew = params.get("new") === "1";
  const config = modules[kind];

  return (
    <>
      <PageHeader title={config.title} description={config.description} />
      <Resource query={projects}>
        {(items) => {
          const selected = startingNew ? "" : requested || "";
          return (
            <ModuleBody
              kind={kind}
              items={items}
              selected={selected}
              startingNew={startingNew}
              onStarted={(projectId) => {
                rememberCase(projectId);
                router.replace(`${pathname}?project=${encodeURIComponent(projectId)}`, { scroll: false });
              }}
            />
          );
        }}
      </Resource>
    </>
  );
}

function ModuleBody({
  kind,
  items,
  selected,
  startingNew,
  onStarted,
}: {
  kind: ModuleKind;
  items: Project[];
  selected: string;
  startingNew: boolean;
  onStarted: (projectId: string) => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();

  useEffect(() => {
    if (selected) rememberCase(selected);
    if (!params.get("project") && !startingNew) {
      const stored = currentCase();
      if (stored) router.replace(`${pathname}?project=${encodeURIComponent(stored)}`, { scroll: false });
    }
  }, [params, pathname, router, selected, startingNew]);

  if (startingNew && kind === "requirements") {
    return (
      <div className="space-y-5">
        <CaseStepper kind={kind} />
        <SectionStart kind="requirements" onStarted={onStarted} />
      </div>
    );
  }

  if (!selected) {
    if (kind === "requirements" && !items.some((project) => !project.archived_at)) {
      return (
        <div className="space-y-5">
          <CaseStepper kind={kind} />
          <SectionStart kind="requirements" onStarted={onStarted} />
        </div>
      );
    }
    return (
      <div className="space-y-5">
        <CaseStepper kind={kind} />
        {items.some((project) => !project.archived_at) ? <CasePicker kind={kind} projects={items} /> : <CaseEmpty kind={kind} />}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <CaseStepper kind={kind} projectId={selected} />
      <SelectedProject key={selected} id={selected} kind={kind} />
    </div>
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
  const { readOnlyReason } = useProject();
  return (
    <div className="space-y-5">
      {readOnlyReason && !readOnlyReason.startsWith("Loading") && !readOnlyReason.startsWith("This project has an active workflow") && (
        <Alert tone="warning">{readOnlyReason}</Alert>
      )}
      <SectionRun />
      {kind === "requirements" && <RequirementsTab includeAnalysis />}
      {kind === "architecture" && <ArchitectureTab />}
      {kind === "products" && <ProductsTab />}
      {kind === "bom" && <BOMTab />}
      {kind === "proposal" && (
        <>
          <ProposalTab />
          <ProposalSend />
        </>
      )}
      <CaseContinue kind={kind} />
    </div>
  );
}
