"use client";

import { useState } from "react";
import Link from "next/link";
import { Archive, ArchiveRestore, FolderKanban, Plus, Search } from "lucide-react";
import { useApi, useDebounced } from "@/hooks/use-api";
import { post, queryString } from "@/services/api";
import type { Domain, Items, Project, ProjectList } from "@/types/api";
import { Card, Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { EmptyState, StatusBadge } from "@/components/ui/feedback";
import { THead, Table, TBody, TD, TH, TR  } from "@/components/ui/table";
import { ErrorState, PageHeader, Pagination, Resource } from "@/components/shared/resource";
import { ConfirmButton } from "@/components/shared/actions";
import { DomainSelect } from "./project-fields";
import { projectUrl, relativeTime } from "@/lib/utils";

export function ProjectTable({ projects, domains, manage = false }: { projects: Project[]; domains: Domain[]; manage?: boolean }) {
  return (
    <Table>
      <THead>
        <TR>
          <TH>Project</TH>
          <TH>Domain</TH>
          <TH>Status</TH>
          <TH>Updated</TH>
          {manage && <TH><span className="sr-only">Actions</span></TH>}
        </TR>
      </THead>
      <TBody>
        {projects.map((project) => (
          <TR key={project.id}>
            <TD className="min-w-52">
              <Link href={projectUrl(project.id)} className="font-medium text-slate-900 hover:text-indigo-600">{project.name}</Link>
              <p className="mt-1 text-xs text-slate-500">{project.customer_name || "No customer specified"}</p>
            </TD>
            <TD className="min-w-40">{domains.find((domain) => domain.key === project.domain)?.name || project.domain}</TD>
            <TD><StatusBadge status={project.archived_at ? "archived" : project.status} /></TD>
            <TD className="whitespace-nowrap text-slate-500">{relativeTime(project.updated_at)}</TD>
            {manage && (
              <TD className="text-right">
                <ConfirmButton
                  variant="ghost"
                  size="sm"
                  title={project.archived_at ? "Restore project?" : "Archive project?"}
                  description={
                    project.archived_at
                      ? `Restore ${project.name} to your active projects.`
                      : `Archive ${project.name}? You can restore it later. Archiving does not refund the project allowance.`
                  }
                  confirmLabel={project.archived_at ? "Restore" : "Archive"}
                  onConfirm={() => post(`/projects/${project.id}/${project.archived_at ? "restore" : "archive"}`)}
                >
                  {project.archived_at ? <ArchiveRestore /> : <Archive />}
                  {project.archived_at ? "Restore" : "Archive"}
                </ConfirmButton>
              </TD>
            )}
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

export function ProjectsPage() {
  const [search, setSearch] = useState("");
  const [domain, setDomain] = useState("");
  const [archived, setArchived] = useState(false);
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const debounced = useDebounced(search);
  const limit = 20;
  const query = useApi<ProjectList>(`/projects${queryString({ search: debounced, domain, archived, limit, offset })}`);
  const domains = useApi<Items<Domain>>("/domains");

  return (
    <>
      <PageHeader
        title="Projects"
        description="Manage your technology projects and open their engineering workspaces."
        actions={<Button asChild><Link href="/new-solution"><Plus /> New solution</Link></Button>}
      />
      <ErrorState error={domains.error} retry={domains.reload} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute top-3 left-3 size-4 text-slate-400" aria-hidden="true" />
          <Input
            aria-label="Search projects"
            placeholder="Search projects or customers"
            maxLength={200}
            className="pl-9"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setOffset(0); }}
          />
        </div>
        <DomainSelect domains={domains.data?.items || []} value={domain} allowAll onChange={(value) => { setDomain(value); setOffset(0); }} />
        <Select aria-label="Project collection" value={archived ? "archived" : "current"} onChange={(e) => { setArchived(e.target.value === "archived"); setOffset(0); }}>
          <option value="current">Current projects</option>
          <option value="archived">Archived projects</option>
        </Select>
        <Select aria-label="Filter current page by status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses on this page</option>
          {Array.from(new Set([...(query.data?.items.map((p) => p.status) || []), ...(status ? [status] : [])])).map((value) => (
            <option key={value} value={value}>{value.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}</option>
          ))}
        </Select>
      </div>
      <Resource query={query}>
        {(data) => {
          const filtered = data.items.filter((project) => !status || project.status === status);
          if (!data.items.length) {
            return (
              <Card>
                <EmptyState
                  icon={FolderKanban}
                  title={search || domain ? "No matching projects" : archived ? "No archived projects" : "Create your first project"}
                  description={search || domain ? "Try a different search or domain." : archived ? "Projects you archive will appear here." : "Upload customer requirements and let specialist agents help engineer a complete solution."}
                  action={!archived && !search && !domain ? <Button asChild><Link href="/new-solution"><Plus /> New solution</Link></Button> : undefined}
                />
              </Card>
            );
          }
          return (
            <Panel title={`${data.total} ${archived ? "archived " : ""}${data.total === 1 ? "project" : "projects"}`} contentClassName="p-0">
              {filtered.length ? (
                <ProjectTable projects={filtered} domains={domains.data?.items || []} manage />
              ) : (
                <EmptyState icon={FolderKanban} title="No projects with this status" compact />
              )}
              <Pagination offset={offset} limit={limit} total={data.total} count={data.items.length} onChange={setOffset} />
            </Panel>
          );
        }}
      </Resource>
    </>
  );
}
