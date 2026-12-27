"use client";

import { useState, type FormEvent } from "react";
import { Database, RefreshCw, Search } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { post } from "@/services/api";
import type { DocumentRecord, Project } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/form";
import { Alert, Badge, EmptyState } from "@/components/ui/feedback";
import { ErrorState, Resource } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { ExternalSource, TextBlock } from "@/components/shared/data-view";
import { humanize } from "@/lib/utils";

interface SearchResult {
  id: string;
  chunk_id: string;
  title: string;
  location: string;
  content: string;
  source_type: string;
  document_id: string | null;
  page_number: number | null;
  url: string;
  score: number;
}

interface SearchBody {
  project_id: string;
  query: string;
  source_types: string[];
  document_id: string | null;
  limit: number;
  semantic: boolean;
  relevant_chunk_ids?: string[];
}

interface SearchResponse {
  items: SearchResult[];
  mode: string;
  evaluation?: { k: number; precision: number; recall: number; reciprocal_rank: number };
}

const sourceTypes = ["project_document", "project_knowledge", "technical_document", "vendor_documentation", "research", "deliverable"];

export function KnowledgeSearch({
  projects,
  documents,
  onPreview,
}: {
  projects: Project[];
  documents: DocumentRecord[];
  onPreview: (id: string) => void;
}) {
  const [projectId, setProjectId] = useState(projects[0]?.id || "");
  const [query, setQuery] = useState("");
  const [sources, setSources] = useState<string[]>([]);
  const [documentId, setDocumentId] = useState("");
  const [limit, setLimit] = useState(10);
  const [semantic, setSemantic] = useState(false);
  const [results, setResults] = useState<SearchResponse | null>(null);
  const [lastSearch, setLastSearch] = useState<SearchBody | null>(null);
  const [relevant, setRelevant] = useState<string[]>([]);
  const search = useAction();
  const index = useAction();
  const status = useApi<{ chunks: number; embedded: number }>(projectId ? `/knowledge/status/${projectId}` : null);
  const project = projects.find((item) => item.id === projectId);
  const availableDocuments = documents.filter((doc) => !doc.project_id || doc.project_id === projectId);

  async function runSearch(body: SearchBody) {
    const result = await search.run(() => post<SearchResponse>("/knowledge/search", body));
    if (result.ok) {
      setResults(result.data);
      setLastSearch(body);
      if (!body.relevant_chunk_ids) setRelevant([]);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!projectId || !query.trim()) return;
    void runSearch({
      project_id: projectId,
      query: query.trim(),
      source_types: sources,
      document_id: documentId || null,
      limit,
      semantic,
    });
  }

  if (!projects.length) {
    return (
      <Panel title="Search knowledge">
        <EmptyState icon={Search} title="Create a project to search" description="Knowledge searches run within a selected project and include your shared reference documents." compact />
      </Panel>
    );
  }

  return (
    <div className="space-y-5">
      <Panel title="Search knowledge" description="Search a project's documents, shared references, research, and generated deliverables.">
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Project">
              <Select value={projectId} onChange={(e) => { setProjectId(e.target.value); setDocumentId(""); setResults(null); setLastSearch(null); }}>
                {projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </Select>
            </Field>
            <Field label="Search query">
              <Input required maxLength={2000} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Enter technical terms or a question" />
            </Field>
            <Field label="Document">
              <Select value={documentId} onChange={(e) => setDocumentId(e.target.value)}>
                <option value="">All documents and sources</option>
                {availableDocuments.map((doc) => <option key={doc.id} value={doc.id}>{doc.filename}</option>)}
              </Select>
            </Field>
            <Field label="Maximum results">
              <Select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
                {[5, 10, 20, 50].map((value) => <option key={value} value={value}>{value}</option>)}
              </Select>
            </Field>
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-slate-800">Source types</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {sourceTypes.map((type) => (
                <Checkbox
                  key={type}
                  label={humanize(type)}
                  checked={sources.includes(type)}
                  onCheckedChange={(checked) => setSources((current) => checked ? [...current, type] : current.filter((item) => item !== type))}
                />
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-500">Leave all source types unselected to search every type.</p>
          </fieldset>
          <Checkbox label="Use semantic search (uses AI embeddings and consumes usage allowance)" checked={semantic} onCheckedChange={setSemantic} />
          <ErrorState error={search.error} />
          <div className="flex justify-end">
            <Button type="submit" loading={search.pending} disabled={!query.trim()}><Search /> Search</Button>
          </div>
        </form>
      </Panel>

      <Panel title="Search index" description="Generate embeddings for documents that are not yet indexed for semantic search.">
        <Resource query={status}>
          {(data) => (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Database className="size-5 text-indigo-600" />
                  <div>
                    <p className="text-sm font-medium">{data.embedded} of {data.chunks} content chunks indexed</p>
                    <p className="text-xs text-slate-500">Indexing consumes AI usage allowance.</p>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  loading={index.pending}
                  disabled={!project || Boolean(project.archived_at) || data.chunks === 0}
                  onClick={() => void index.run(() => post<{ indexed: number }>(`/knowledge/index/${projectId}`), "Search index updated.")}
                >
                  <RefreshCw /> Update index
                </Button>
              </div>
              <ErrorState error={index.error} />
            </div>
          )}
        </Resource>
      </Panel>

      {results && (
        <Panel title={`Search results (${results.items.length})`} action={<Badge tone="info">{results.mode === "hybrid" ? "Semantic and keyword" : "Keyword"}</Badge>}>
          {results.items.length ? (
            <div className="space-y-4">
              <ol className="divide-y divide-slate-100">
                {results.items.map((result) => (
                  <li key={result.id} className="space-y-2 py-4 first:pt-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900">
                          {result.document_id ? (
                            <button type="button" className="text-left text-indigo-600 hover:underline" onClick={() => onPreview(result.document_id!)}>{result.title}</button>
                          ) : result.url ? <ExternalSource url={result.url}>{result.title}</ExternalSource> : result.title}
                        </h3>
                        <p className="mt-1 text-xs break-words text-slate-500">
                          {humanize(result.source_type)}{result.location ? ` · ${result.location}` : ""}
                        </p>
                      </div>
                      <Badge>Relevance {result.score.toFixed(3)}</Badge>
                    </div>
                    <TextBlock>{result.content}</TextBlock>
                    <Checkbox
                      label="Mark as relevant"
                      checked={relevant.includes(result.chunk_id)}
                      onCheckedChange={(checked) => setRelevant((current) => checked ? [...current, result.chunk_id] : current.filter((id) => id !== result.chunk_id))}
                    />
                  </li>
                ))}
              </ol>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <p className="text-xs text-slate-500">Mark relevant results to evaluate retrieval quality.</p>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!relevant.length || !lastSearch}
                  loading={search.pending}
                  onClick={() => lastSearch && void runSearch({ ...lastSearch, relevant_chunk_ids: relevant })}
                >
                  Evaluate retrieval
                </Button>
              </div>
              {results.evaluation && (
                <Alert title={`Retrieval evaluation (top ${results.evaluation.k})`}>
                  Precision {(results.evaluation.precision * 100).toFixed(1)}% · Recall {(results.evaluation.recall * 100).toFixed(1)}% · Reciprocal rank {results.evaluation.reciprocal_rank.toFixed(2)}
                </Alert>
              )}
            </div>
          ) : <EmptyState icon={Search} title="No results found" description="Try different terms or remove some filters." compact />}
        </Panel>
      )}
    </div>
  );
}
