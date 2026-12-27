"use client";

import { useMemo, useState } from "react";
import { useApi } from "@/hooks/use-api";
import { useAllProjects } from "@/hooks/use-projects";
import type { DocumentList, Trial } from "@/types/api";
import { Tabs } from "@/components/ui/tabs";
import { PageHeader, Resource } from "@/components/shared/resource";
import { DocumentManager, DocumentPreview } from "@/features/documents/document-manager";
import { KnowledgeSearch } from "./knowledge-search";

export function KnowledgePage() {
  const [tab, setTab] = useState("search");
  const [preview, setPreview] = useState<string | null>(null);
  const projects = useAllProjects(true);
  const documents = useApi<DocumentList>("/knowledge/documents");
  const trial = useApi<Trial>("/trial/status");
  const names = useMemo(
    () => Object.fromEntries((projects.data || []).map((project) => [project.id, project.name])),
    [projects.data],
  );

  return (
    <>
      <PageHeader title="Knowledge Base" description="Manage private technical references and retrieve source material for your projects." />
      <Tabs
        label="Knowledge base"
        value={tab}
        onValueChange={setTab}
        items={[
          { value: "search", label: "Search" },
          { value: "documents", label: "Documents" },
        ]}
      >
        {tab === "search" ? (
          <Resource query={projects}>
            {(items) => (
              <Resource query={documents}>
                {(docs) => <KnowledgeSearch projects={items.filter((project) => !project.archived_at)} documents={docs.items} onPreview={setPreview} />}
              </Resource>
            )}
          </Resource>
        ) : (
          <Resource query={projects}>
            {() => (
              <DocumentManager
                knowledge
                editable={trial.data?.status === "active"}
                projectNames={names}
              />
            )}
          </Resource>
        )}
      </Tabs>
      {preview && <DocumentPreview id={preview} onClose={() => setPreview(null)} />}
    </>
  );
}
