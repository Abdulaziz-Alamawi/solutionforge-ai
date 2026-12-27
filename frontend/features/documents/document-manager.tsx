"use client";

import { useRef, useState, type DragEvent } from "react";
import { Download, Eye, FileText, RefreshCw, Trash2, UploadCloud } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { post, remove } from "@/services/api";
import type { DocumentDetail, DocumentList, DocumentRecord } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Alert, EmptyState, StatusBadge } from "@/components/ui/feedback";
import { Field, Select } from "@/components/ui/form";
import { THead, Table, TBody, TD, TH, TR  } from "@/components/ui/table";
import { ErrorState, Resource } from "@/components/shared/resource";
import { ConfirmButton, DownloadButton, useAction } from "@/components/shared/actions";
import { BulletList, DataView, Disclosure, TextBlock } from "@/components/shared/data-view";
import { cn, errorMessage, formatBytes, formatDate, humanize } from "@/lib/utils";

const ACCEPTED = ["pdf", "docx", "xlsx", "csv", "txt"];

export function DocumentPreview({ id, onClose }: { id: string; onClose: () => void }) {
  const query = useApi<DocumentDetail>(`/documents/${id}`);
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }} title={query.data?.filename || "Document preview"} description="Extracted content from the original document." className="max-w-4xl">
      <Resource query={query}>
        {(doc) => (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={doc.status} />
                <span className="text-sm text-slate-500">{formatBytes(doc.size_bytes)} · {doc.pages.length} pages or sections</span>
              </div>
              <DownloadButton path={`/documents/${doc.id}/download`} filename={doc.filename}><Download /> Original file</DownloadButton>
            </div>
            {doc.error && <Alert tone="danger" title="Extraction failed">{doc.error}</Alert>}
            {doc.warnings?.length > 0 && <Alert tone="warning" title="Extraction warnings"><BulletList items={doc.warnings} /></Alert>}
            {Object.keys(doc.metadata_json || {}).length > 0 && (
              <Disclosure title="Document metadata"><DataView value={doc.metadata_json} /></Disclosure>
            )}
            {doc.pages.map((page) => (
              <section key={page.id} className="rounded-lg border border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3">
                  <h3 className="text-sm font-semibold">{page.label || `Page ${page.page_number}`}</h3>
                  <span className="text-xs text-slate-500">{humanize(page.extraction_method)} · {humanize(page.confidence)} confidence</span>
                </div>
                <div className="space-y-4 p-4">
                  {page.confidence === "low" && <Alert tone="warning">Low-confidence extraction. Compare this content with the original document.</Alert>}
                  {page.content ? <TextBlock>{page.content}</TextBlock> : <p className="text-sm text-slate-400">No text was extracted from this section.</p>}
                  {page.tables?.map((table, index) => (
                    <div key={index} className="overflow-hidden rounded-lg border border-slate-200">
                      <p className="px-4 py-2 text-xs font-semibold text-slate-500">Table {index + 1}</p>
                      <Table>
                        <TBody>
                          {table.map((row, rowIndex) => (
                            <TR key={rowIndex}>
                              {row.map((cell, cellIndex) => <TD key={cellIndex} className="whitespace-pre-wrap">{cell}</TD>)}
                            </TR>
                          ))}
                        </TBody>
                      </Table>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </Resource>
    </Dialog>
  );
}

export function DocumentManager({
  projectId,
  editable,
  knowledge = false,
  projectNames,
}: {
  projectId?: string;
  editable: boolean;
  knowledge?: boolean;
  projectNames?: Record<string, string>;
}) {
  const path = knowledge ? "/knowledge/documents" : `/projects/${projectId}/documents`;
  const query = useApi<DocumentList>(path);
  const [preview, setPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [category, setCategory] = useState("technical_document");
  const [filter, setFilter] = useState("all");
  const input = useRef<HTMLInputElement>(null);
  const uploadLock = useRef(false);
  const action = useAction();

  async function upload(files: File[]) {
    if (!files.length || uploadLock.current || !editable) return;
    uploadLock.current = true;
    setUploading(true);
    setErrors([]);
    const failures: string[] = [];
    try {
      for (let index = 0; index < files.length; index++) {
        const file = files[index];
        setUploadProgress(`Uploading and extracting ${index + 1} of ${files.length}: ${file.name}`);
        const extension = file.name.split(".").pop()?.toLowerCase() || "";
        if (!ACCEPTED.includes(extension)) {
          failures.push(`${file.name}: supported formats are PDF, DOCX, XLSX, CSV, and TXT.`);
          continue;
        }
        if (!file.size) {
          failures.push(`${file.name}: the file is empty.`);
          continue;
        }
        try {
          const body = new FormData();
          body.append("file", file);
          if (knowledge) body.append("category", category);
          await post<DocumentRecord>(path, body);
        } catch (error) {
          failures.push(`${file.name}: ${errorMessage(error)}`);
        }
      }
    } finally {
      setErrors(failures);
      setUploading(false);
      setUploadProgress("");
      uploadLock.current = false;
      if (input.current) input.current.value = "";
    }
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (editable && !uploading) void upload(Array.from(event.dataTransfer.files));
  }

  return (
    <div className="space-y-5">
      <ErrorState error={action.error} />
      {errors.length > 0 && <Alert tone="danger" title="Some files could not be uploaded"><BulletList items={errors} /></Alert>}
      {editable && (
        <Panel title={knowledge ? "Add reference documents" : "Upload project documents"}>
          {knowledge && (
            <Field label="Document category" className="mb-4 max-w-sm">
              <Select value={category} disabled={uploading} onChange={(e) => setCategory(e.target.value)}>
                <option value="technical_document">Technical document</option>
                <option value="vendor_documentation">Vendor documentation</option>
              </Select>
            </Field>
          )}
          <div
            onDragOver={(event) => { event.preventDefault(); if (!uploading) setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={drop}
            className={cn(
              "flex flex-col items-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors",
              dragging ? "border-indigo-500 bg-indigo-50" : "border-slate-200 bg-slate-50/60",
            )}
          >
            <UploadCloud className="mb-3 size-7 text-indigo-600" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-800">
              {knowledge ? "Drop technical references here" : "Drop an RFP, RFQ, RFI, or requirements document here"}
            </p>
            <p className="mt-1 mb-4 text-xs text-slate-500">PDF, DOCX, XLSX, CSV, or TXT</p>
            <input
              ref={input}
              type="file"
              multiple
              accept=".pdf,.docx,.xlsx,.csv,.txt"
              className="sr-only"
              tabIndex={-1}
              aria-label="Choose documents to upload"
              onChange={(event) => void upload(Array.from(event.target.files || []))}
            />
            <Button variant="outline" loading={uploading} onClick={() => input.current?.click()}>
              {!uploading && <UploadCloud />} {uploading ? "Uploading…" : "Choose files"}
            </Button>
            <p role="status" className="mt-2 text-xs break-all text-slate-500">{uploadProgress}</p>
          </div>
        </Panel>
      )}
      <Resource query={query}>
        {(data) => {
          const documents = data.items.filter((doc) => {
            if (!knowledge || filter === "all") return true;
            if (filter === "shared") return !doc.project_id;
            return doc.project_id === filter;
          });
          return (
            <div className="space-y-4">
              {!data.ocr_available && (
                <Alert tone="warning" title="Optical character recognition is unavailable">
                  Scanned PDF pages cannot be read on this server. Upload a searchable PDF or another text-based document, or ask the administrator to configure OCR.
                </Alert>
              )}
              <Panel
                title={`Documents (${documents.length})`}
                contentClassName="p-0"
                action={
                  knowledge ? (
                    <Select aria-label="Filter documents by project" value={filter} onChange={(e) => setFilter(e.target.value)} className="w-56">
                      <option value="all">All documents</option>
                      <option value="shared">Shared reference documents</option>
                      {Object.entries(projectNames || {}).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                    </Select>
                  ) : undefined
                }
              >
                {documents.length === 0 ? (
                  <EmptyState icon={FileText} title="No documents yet" description="Uploaded documents and their extracted content will appear here." compact />
                ) : (
                  <Table>
                    <THead>
                      <TR>
                        <TH>Document</TH>
                        <TH>Status</TH>
                        <TH>Uploaded</TH>
                        <TH><span className="sr-only">Actions</span></TH>
                      </TR>
                    </THead>
                    <TBody>
                      {documents.map((doc) => {
                        const canEdit = knowledge ? editable && !doc.project_id : editable;
                        return (
                          <TR key={doc.id}>
                            <TD className="min-w-52">
                              <button type="button" onClick={() => setPreview(doc.id)} className="flex items-start gap-2 text-left font-medium text-slate-900 hover:text-indigo-600">
                                <FileText className="mt-0.5 size-4 shrink-0 text-slate-400" />
                                <span className="break-all">{doc.filename}</span>
                              </button>
                              <p className="mt-1 text-xs text-slate-500">
                                {formatBytes(doc.size_bytes)}
                                {knowledge && ` · ${doc.project_id ? projectNames?.[doc.project_id] || "Project document" : humanize(doc.category)}`}
                              </p>
                              {doc.error && <p className="mt-1 text-xs text-red-600">{doc.error}</p>}
                              {doc.warnings?.length > 0 && (
                                <div className="mt-1 text-xs text-amber-700">
                                  {doc.warnings.map((warning, index) => <p key={index}>{typeof warning === "string" ? warning : JSON.stringify(warning)}</p>)}
                                </div>
                              )}
                            </TD>
                            <TD><StatusBadge status={doc.status} /></TD>
                            <TD className="whitespace-nowrap">{formatDate(doc.created_at)}</TD>
                            <TD>
                              <div className="flex items-start justify-end gap-1">
                                <Button variant="ghost" size="icon" aria-label={`Preview ${doc.filename}`} title="Preview" onClick={() => setPreview(doc.id)}><Eye /></Button>
                                <DownloadButton variant="ghost" size="icon" path={`/documents/${doc.id}/download`} filename={doc.filename} ariaLabel={`Download ${doc.filename}`}><Download /></DownloadButton>
                                {canEdit && (
                                  <>
                                    <ConfirmButton
                                      variant="ghost"
                                      size="icon"
                                      aria-label={`Extract ${doc.filename} again`}
                                      title="Extract document again?"
                                      description="The server will extract this document again. Existing deliverables may require a new review."
                                      confirmLabel="Extract again"
                                      disabled={action.pending || uploading}
                                      onConfirm={() => post(`/documents/${doc.id}/reextract`)}
                                    >
                                      <RefreshCw />
                                    </ConfirmButton>
                                    <ConfirmButton
                                      variant="ghost"
                                      size="icon"
                                      aria-label={`Delete ${doc.filename}`}
                                      title="Delete document?"
                                      description={`Permanently delete ${doc.filename} and its extracted content? Existing deliverables may require a new review.`}
                                      confirmLabel="Delete document"
                                      destructive
                                      disabled={uploading}
                                      onConfirm={() => remove(`/documents/${doc.id}`)}
                                    >
                                      <Trash2 className="text-red-600" />
                                    </ConfirmButton>
                                  </>
                                )}
                              </div>
                            </TD>
                          </TR>
                        );
                      })}
                    </TBody>
                  </Table>
                )}
              </Panel>
            </div>
          );
        }}
      </Resource>
      {preview && <DocumentPreview id={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}
