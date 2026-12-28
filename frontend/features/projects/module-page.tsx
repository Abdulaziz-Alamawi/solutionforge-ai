"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAllProjects } from "@/hooks/use-projects";
import { useApi } from "@/hooks/use-api";
import type { Project } from "@/types/api";
import { Button } from "@/components/ui/button";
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
import { CaseContinue, CaseEmpty, CaseStepper } from "./case-flow";

export type { ModuleKind };

const modules: Record<ModuleKind, { title: string; description: string }> = {
  requirements: {
    title: "RFP Analysis",
    description: "Upload or paste one customer RFP. The same case continues through architecture, products, costs, the proposal, and send.",
  },
  architecture: {
    title: "Solution Architect",
    description: "Review the architecture for the current RFP case. Progress, results, and approval stay on this page.",
  },
  products: {
    title: "Product Research",
    description: "Review product recommendations for the current RFP case. Progress and results stay on this page.",
  },
  bom: {
    title: "Bill of Materials",
    description: "Review costs for the current RFP case. Progress, results, and approval stay on this page.",
  },
  proposal: {
    title: "Proposals",
    description: "Review, download, and send the proposal for the current RFP case.",
  },
};

export function ModulePage({ kind }: { kind: ModuleKind }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const projects = useAllProjects(true);
  const requested = params.get("project");
  const config = modules[kind];
  const [startingNew, setStartingNew] = useState(false);

  return (
    <>
      <PageHeader title={config.title} description={config.description} />
      <Resource query={projects}>
        {(items) => {
          const latest = items.find((project) => !project.archived_at) || items[0];
          const selected = requested || (!startingNew ? latest?.id || "" : "");
          return (
            <ModuleBody
              kind={kind}
              items={items}
              selected={selected}
              startingNew={startingNew}
              onStartNew={() => setStartingNew(true)}
              onCancelNew={() => setStartingNew(false)}
              onStarted={(projectId) => {
                setStartingNew(false);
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
  onStartNew,
  onCancelNew,
  onStarted,
}: {
  kind: ModuleKind;
  items: Project[];
  selected: string;
  startingNew: boolean;
  onStartNew: () => void;
  onCancelNew: () => void;
  onStarted: (projectId: string) => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();

  useEffect(() => {
    if (!params.get("project") && selected && !startingNew) {
      router.replace(`${pathname}?project=${encodeURIComponent(selected)}`, { scroll: false });
    }
  }, [params, pathname, router, selected, startingNew]);

  if (kind !== "requirements" && (!selected || startingNew)) {
    return (
      <div className="space-y-5">
        <CaseStepper kind={kind} />
        <CaseEmpty kind={kind} />
      </div>
    );
  }

  if (!selected || startingNew) {
    return (
      <div className="space-y-5">
        <CaseStepper kind={kind} />
        <SectionStart kind="requirements" projects={items} onStarted={onStarted} />
        {startingNew && selected && (
          <Button variant="outline" onClick={onCancelNew}>Back to current case</Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <CaseStepper kind={kind} projectId={selected} />
      {kind === "requirements" && (
        <div className="flex justify-end">
          <Button variant="outline" onClick={onStartNew}>Analyze another RFP</Button>
        </div>
      )}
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
      <CaseContinue kind={kind} />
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
    </div>
  );
}
