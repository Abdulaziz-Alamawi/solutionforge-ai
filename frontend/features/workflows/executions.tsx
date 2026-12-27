"use client";

import { useState } from "react";
import Link from "next/link";
import { Bot } from "lucide-react";
import type { Execution } from "@/types/api";
import { THead, Table, TBody, TD, TH, TR  } from "@/components/ui/table";
import { Alert, EmptyState, Progress, StatusBadge } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { DataView } from "@/components/shared/data-view";
import { formatDate, formatDuration, humanize, projectUrl } from "@/lib/utils";

export function ExecutionTable({ executions, compact = false }: { executions: Execution[]; compact?: boolean }) {
  const [selected, setSelected] = useState<Execution | null>(null);
  if (!executions.length) {
    return <EmptyState icon={Bot} title="No agent executions" description="Agent activity will appear here when a workflow starts." compact />;
  }
  return (
    <>
      <Table>
        <THead>
          <TR>
            <TH>Agent</TH>
            <TH>Status</TH>
            {!compact && <TH>Progress</TH>}
            <TH>Started</TH>
            {!compact && <TH>Completed</TH>}
            <TH><span className="sr-only">Details</span></TH>
          </TR>
        </THead>
        <TBody>
          {executions.map((execution) => (
            <TR key={execution.id}>
              <TD className="min-w-56 max-w-sm">
                <p className="font-medium text-slate-900">{execution.agent_name || humanize(execution.agent)}</p>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">{execution.task}</p>
                {execution.project_name && (
                  <Link href={projectUrl(execution.project_id, "analysis")} className="mt-1 inline-block text-xs text-indigo-600 hover:underline">
                    {execution.project_name}
                  </Link>
                )}
              </TD>
              <TD><StatusBadge status={execution.status} /></TD>
              {!compact && (
                <TD className="min-w-28">
                  {execution.status === "running" ? (
                    <span className="text-xs text-slate-500">In progress</span>
                  ) : (
                    <>
                      <Progress value={execution.status === "completed" ? 100 : execution.progress || 0} label={`${humanize(execution.agent)} progress`} />
                      <span className="mt-1 block text-xs text-slate-500">{execution.status === "completed" ? 100 : execution.progress || 0}%</span>
                    </>
                  )}
                </TD>
              )}
              <TD className="whitespace-nowrap text-xs">{formatDate(execution.started_at, true)}</TD>
              {!compact && <TD className="whitespace-nowrap text-xs">{formatDate(execution.completed_at, true)}</TD>}
              <TD><Button variant="ghost" size="sm" onClick={() => setSelected(execution)}>Details</Button></TD>
            </TR>
          ))}
        </TBody>
      </Table>
      {selected && (
        <Dialog open onOpenChange={(open) => { if (!open) setSelected(null); }} title={selected.agent_name || humanize(selected.agent)} description={selected.task} className="max-w-3xl">
          <div className="space-y-5">
            <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
              <div><dt className="mb-1 text-xs text-slate-500">Status</dt><dd><StatusBadge status={selected.status} /></dd></div>
              <div><dt className="mb-1 text-xs text-slate-500">Attempt / revision</dt><dd>{selected.attempt} / {selected.revision}</dd></div>
              <div><dt className="mb-1 text-xs text-slate-500">Duration</dt><dd>{selected.completed_at ? formatDuration(selected.duration_ms / 1000) : "—"}</dd></div>
              <div><dt className="mb-1 text-xs text-slate-500">Started</dt><dd>{formatDate(selected.started_at, true)}</dd></div>
              <div><dt className="mb-1 text-xs text-slate-500">Completed</dt><dd>{formatDate(selected.completed_at, true)}</dd></div>
            </dl>
            {selected.error && <Alert tone="danger" title="Execution error">{selected.error}</Alert>}
            <div className="border-t border-slate-100 pt-4">
              <h3 className="mb-3 text-sm font-semibold">Result</h3>
              {selected.output_data !== undefined && selected.output_data !== null ? (
                <DataView value={selected.output_data} />
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-slate-500">No result is included in this view.</p>
                  <Button asChild variant="outline"><Link href={projectUrl(selected.project_id, "analysis")}>Open project analysis</Link></Button>
                </div>
              )}
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
