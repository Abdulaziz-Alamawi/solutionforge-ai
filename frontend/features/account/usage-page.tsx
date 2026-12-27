"use client";

import { useState } from "react";
import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { useAllProjects } from "@/hooks/use-projects";
import type { UsageData, UsageHistory } from "@/types/admin";
import { Panel } from "@/components/ui/card";
import { Alert, EmptyState, StatusBadge } from "@/components/ui/feedback";
import { THead, Table, TBody, TD, TH, TR  } from "@/components/ui/table";
import { PageHeader, Pagination, Resource } from "@/components/shared/resource";
import { BulletList } from "@/components/shared/data-view";
import { UsageChart } from "@/components/shared/charts";
import { TrialQuotas } from "@/features/workflows/launch-analysis";
import { formatDate, formatDuration, formatMoney, formatNumber, humanize, projectUrl } from "@/lib/utils";

export function UsagePage() {
  const query = useApi<UsageData>("/usage/me");
  const [offset, setOffset] = useState(0);
  const limit = 25;
  const history = useApi<UsageHistory>(`/usage/history?limit=${limit}&offset=${offset}`);
  const projects = useAllProjects(true);
  const names = new Map((projects.data || []).map((project) => [project.id, project.name]));

  return (
    <>
      <PageHeader title="Usage & Trial" description="Review your free trial, remaining allowances, and recorded AI usage." />
      <div className="space-y-6">
        <Resource query={query}>
          {(data) => (
            <>
              <Panel title="Free trial" action={<StatusBadge status={data.trial.status} />}>
                <div className="space-y-6">
                  <dl className="grid gap-4 sm:grid-cols-3">
                    <div><dt className="text-xs text-slate-500">Plan</dt><dd className="mt-1 text-sm font-medium">{humanize(data.trial.plan)}</dd></div>
                    <div><dt className="text-xs text-slate-500">Started</dt><dd className="mt-1 text-sm font-medium">{formatDate(data.trial.started_at, true)}</dd></div>
                    <div><dt className="text-xs text-slate-500">Expiration</dt><dd className="mt-1 text-sm font-medium">{formatDate(data.trial.expires_at, true)}</dd></div>
                  </dl>
                  <TrialQuotas trial={data.trial} />
                  {data.trial.restrictions.length > 0 ? (
                    <Alert tone="warning" title="Current restrictions"><BulletList items={data.trial.restrictions} /></Alert>
                  ) : <Alert tone="success">Your account currently has no usage restrictions.</Alert>}
                  <p className="text-xs text-slate-500">To extend your trial or change your allowance, contact the platform administrator.</p>
                </div>
              </Panel>

              <div className="grid gap-6 xl:grid-cols-3">
                <Panel className="xl:col-span-2" title="AI usage by project" description="Estimated cost in USD.">
                  {data.by_project.length ? (
                    <UsageChart
                      horizontal
                      currency
                      label="Estimated cost"
                      data={[...data.by_project].sort((a, b) => b.estimated_cost_usd - a.estimated_cost_usd).slice(0, 10).map((item) => ({
                        name: item.project_name.length > 20 ? `${item.project_name.slice(0, 19)}…` : item.project_name,
                        value: item.estimated_cost_usd,
                      }))}
                    />
                  ) : <EmptyState icon={BarChart3} title="No AI usage recorded" compact />}
                </Panel>
                <Panel title="Execution limits">
                  <dl className="space-y-4 text-sm">
                    {[
                      ["Cost limit per workflow", formatMoney(data.limits.workflow_cost_limit_usd)],
                      ["Cost limit per project", formatMoney(data.limits.project_cost_limit_usd)],
                      ["Maximum agent executions", formatNumber(data.limits.max_agent_executions)],
                      ["Maximum workflow duration", formatDuration(data.limits.max_workflow_seconds)],
                    ].map(([label, value]) => (
                      <div key={label} className="flex justify-between gap-3 border-b border-slate-100 pb-3 last:border-0 last:pb-0">
                        <dt className="text-slate-600">{label}</dt><dd className="font-medium">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </Panel>
              </div>

              <Panel title="Project usage details" contentClassName="p-0">
                {data.by_project.length ? (
                  <Table>
                    <THead><TR><TH>Project</TH><TH>AI calls</TH><TH>Tokens</TH><TH>Estimated cost</TH></TR></THead>
                    <TBody>
                      {data.by_project.map((item, index) => (
                        <TR key={item.project_id || index}>
                          <TD>{item.project_id && names.has(item.project_id) ? <Link className="font-medium text-indigo-600 hover:underline" href={projectUrl(item.project_id)}>{item.project_name}</Link> : item.project_name}</TD>
                          <TD>{formatNumber(item.calls)}</TD>
                          <TD>{formatNumber(item.tokens)}</TD>
                          <TD>{formatMoney(item.estimated_cost_usd, "USD", true)}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                ) : <p className="p-5 text-sm text-slate-500">No project usage recorded.</p>}
                <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">{data.notice}</p>
              </Panel>
            </>
          )}
        </Resource>

        <Resource query={history}>
          {(data) => (
            <div className="space-y-6">
              <Panel title="AI usage history" contentClassName="p-0">
                {data.items.length ? (
                  <Table>
                    <THead><TR><TH>Date</TH><TH>Project</TH><TH>Agent</TH><TH>Model</TH><TH>Input / output tokens</TH><TH>Estimated cost</TH><TH>Status</TH></TR></THead>
                    <TBody>
                      {data.items.map((item) => (
                        <TR key={item.id}>
                          <TD className="whitespace-nowrap">{formatDate(item.created_at, true)}</TD>
                          <TD>{item.project_id ? names.get(item.project_id) || "Unavailable project" : "—"}</TD>
                          <TD>{humanize(item.agent)}</TD>
                          <TD>{item.model}<span className="mt-1 block text-xs text-slate-500">{humanize(item.operation)}</span></TD>
                          <TD className="whitespace-nowrap">{formatNumber(item.input_tokens)} / {formatNumber(item.output_tokens)}</TD>
                          <TD>{formatMoney(item.estimated_cost_usd, "USD", true)}</TD>
                          <TD><StatusBadge status={item.status} />{item.error && <p className="mt-1 max-w-60 text-xs text-red-600">{item.error}</p>}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                ) : <p className="p-5 text-sm text-slate-500">No AI calls on this page.</p>}
              </Panel>
              <Panel title="Allowance history" contentClassName="p-0">
                {data.quota_events.length ? (
                  <Table>
                    <THead><TR><TH>Date</TH><TH>Allowance</TH><TH>Project</TH><TH>Quantity</TH></TR></THead>
                    <TBody>
                      {data.quota_events.map((item) => (
                        <TR key={item.id}>
                          <TD>{formatDate(item.created_at, true)}</TD>
                          <TD>{humanize(item.kind)}</TD>
                          <TD>{item.project_id ? names.get(item.project_id) || "Unavailable project" : "—"}</TD>
                          <TD>{item.quantity}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                ) : <p className="p-5 text-sm text-slate-500">No allowance events on this page.</p>}
              </Panel>
              <Panel contentClassName="p-0">
                <Pagination offset={offset} limit={limit} count={Math.max(data.items.length, data.quota_events.length)} onChange={setOffset} />
                {offset === 0 && Math.max(data.items.length, data.quota_events.length) < limit && (
                  <p className="px-4 py-3 text-xs text-slate-500">End of usage history.</p>
                )}
              </Panel>
            </div>
          )}
        </Resource>
      </div>
    </>
  );
}
