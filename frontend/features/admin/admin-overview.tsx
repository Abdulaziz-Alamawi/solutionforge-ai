"use client";

import Link from "next/link";
import { Activity, Bot, CheckCircle2, CircleDollarSign, FileSearch, FolderKanban, FolderOpen, RefreshCw, UserCheck, Users, UserX } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import type { AdminDashboard, AdminUsage, SystemHealth } from "@/types/admin";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState, StatusBadge } from "@/components/ui/feedback";
import { THead, Table, TBody, TD, TH, TR  } from "@/components/ui/table";
import { PageHeader, Resource, StatCard } from "@/components/shared/resource";
import { DataView, Disclosure } from "@/components/shared/data-view";
import { UsageChart } from "@/components/shared/charts";
import { refreshAll } from "@/hooks/use-api";
import { formatDate, formatNumber, formatMoney, humanize } from "@/lib/utils";

export function HealthPanel() {
  const health = useApi<SystemHealth>("/admin/system/health", 60000);
  return (
    <Panel title="System health" action={health.data ? <StatusBadge status={health.data.status} /> : undefined}>
      <Resource query={health}>
        {(data) => (
          <div className="space-y-4">
            <dl className="grid gap-3 sm:grid-cols-2">
              {[
                ["Database", data.database === "connected", humanize(data.database)],
                ["Vector search", data.pgvector, data.pgvector ? "Available" : "Unavailable"],
                ["File storage", data.storage.available, `${humanize(data.storage.backend)} · ${data.storage.available ? "Available" : "Unavailable"}`],
                ["AI provider", data.ai_configured, data.ai_configured ? "Configured" : "Not configured"],
                ["Web research", data.research_configured, data.research_configured ? "Configured" : "Not configured"],
                ["OCR", data.ocr_available, data.ocr_available ? "Available" : "Unavailable"],
                ["Email delivery", data.email_configured, data.email_configured ? "Configured" : "Not configured"],
              ].map(([label, ok, value]) => (
                <div key={String(label)} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
                  <dt className="text-slate-600">{label}</dt>
                  <dd><Badge tone={ok ? "success" : "warning"}>{value}</Badge></dd>
                </div>
              ))}
            </dl>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg border border-slate-200 p-3"><p className="text-xs text-slate-500">Running workflows</p><p className="mt-1 text-lg font-semibold">{data.running_workflows}</p></div>
              <div className="rounded-lg border border-slate-200 p-3"><p className="text-xs text-slate-500">Queued workflows</p><p className="mt-1 text-lg font-semibold">{data.queued_workflows}</p></div>
            </div>
          </div>
        )}
      </Resource>
    </Panel>
  );
}

export function AdminOverview() {
  const query = useApi<AdminDashboard>("/admin/dashboard", 30000);
  const usage = useApi<AdminUsage>("/admin/usage", 60000);
  const emails = new Map((usage.data?.items || []).map((item) => [item.user_id, item.email]));
  const userLabel = (id: string | null) => id ? emails.get(id) || id : "System";

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Platform overview"
        description="Monitor accounts, projects, AI consumption, and platform health."
        actions={<Button variant="outline" onClick={refreshAll}><RefreshCw /> Refresh</Button>}
      />
      <Resource query={query}>
        {(data) => (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatCard label="Total users" value={data.users.total} icon={Users} detail={`${data.users.suspended} suspended`} />
              <StatCard label="Active users" value={data.users.active} icon={UserCheck} />
              <StatCard label="Trial users" value={data.users.trial} icon={Activity} />
              <StatCard label="Expired trials" value={data.users.expired_trials} icon={UserX} />
              <StatCard label="Total projects" value={data.projects.total} icon={FolderKanban} />
              <StatCard label="Active projects" value={data.projects.active} icon={FolderOpen} />
              <StatCard label="Completed projects" value={data.projects.completed} icon={CheckCircle2} />
              <StatCard label="RFP analyses" value={data.analyses} icon={FileSearch} />
              <StatCard label="AI API calls" value={formatNumber(data.ai.calls)} icon={Bot} />
              <StatCard label="AI tokens" value={formatNumber(data.ai.tokens)} icon={Activity} />
              <StatCard label="Estimated API cost" value={formatMoney(data.ai.estimated_cost_usd, "USD", true)} icon={CircleDollarSign} detail="Actual provider billing may differ" />
              <Panel title="Platform controls" className="[&>div:first-child]:py-3" contentClassName="p-4">
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between gap-2"><span>Registration</span><Badge tone={data.settings.registration_enabled ? "success" : "neutral"}>{data.settings.registration_enabled ? "Enabled" : "Disabled"}</Badge></div>
                  <div className="flex justify-between gap-2"><span>AI processing</span><Badge tone={data.settings.ai_paused ? "warning" : "success"}>{data.settings.ai_paused ? "Paused" : "Enabled"}</Badge></div>
                  <Link href="/admin/settings" className="block font-medium text-indigo-600 hover:underline">Manage settings</Link>
                </div>
              </Panel>
            </div>

            <div className="grid items-start gap-6 xl:grid-cols-2">
              <Panel title="AI usage over the last 14 days" description="Estimated daily cost in USD.">
                <Resource query={usage}>
                  {(usageData) => <UsageChart label="Estimated cost" currency data={usageData.daily.map((day) => ({ name: day.date.slice(5), value: day.estimated_cost_usd }))} />}
                </Resource>
              </Panel>
              <HealthPanel />
            </div>

            <Panel title="Usage by user" contentClassName="p-0" action={<Link href="/admin/usage" className="text-sm font-medium text-indigo-600 hover:underline">View all usage</Link>}>
              <Resource query={usage}>
                {(usageData) => <AdminUsageTable items={[...usageData.items].sort((a, b) => b.estimated_cost_usd - a.estimated_cost_usd).slice(0, 10)} />}
              </Resource>
            </Panel>

            <div className="grid items-start gap-6 xl:grid-cols-2">
              <Panel title="Failed workflows" contentClassName="p-0">
                {data.failed_workflows.length ? (
                  <Table>
                    <THead><TR><TH>User</TH><TH>Stage</TH><TH>Error</TH><TH>Date</TH></TR></THead>
                    <TBody>
                      {data.failed_workflows.map((workflow) => (
                        <TR key={workflow.id}>
                          <TD className="break-all">{userLabel(workflow.user_id)}</TD>
                          <TD>{humanize(workflow.stage)}</TD>
                          <TD>{humanize(workflow.error_code)}</TD>
                          <TD className="whitespace-nowrap">{formatDate(workflow.created_at, true)}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                ) : <EmptyState icon={CheckCircle2} title="No failed workflows" compact />}
              </Panel>
              <Panel title="Recent registrations" contentClassName="p-0">
                {data.recent_registrations.length ? (
                  <ul className="divide-y divide-slate-100">
                    {data.recent_registrations.map((user) => (
                      <li key={user.id} className="flex flex-wrap justify-between gap-2 px-5 py-3">
                        <div className="min-w-0"><p className="text-sm font-medium">{user.full_name}</p><p className="text-xs break-all text-slate-500">{user.email}</p></div>
                        <span className="text-xs text-slate-500">{formatDate(user.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                ) : <EmptyState icon={Users} title="No registrations" compact />}
              </Panel>
            </div>

            <div className="grid items-start gap-6 xl:grid-cols-2">
              <Panel title="System errors">
                {data.system_errors.length ? (
                  <div className="space-y-3">
                    {data.system_errors.map((error) => (
                      <Disclosure key={error.id} title={`${humanize(error.source)} — ${error.message}`}>
                        <p className="mb-3 text-xs text-slate-500">{formatDate(error.created_at, true)}</p>
                        <DataView value={error.details} />
                      </Disclosure>
                    ))}
                  </div>
                ) : <p className="text-sm text-slate-500">No system errors recorded.</p>}
              </Panel>
              <Panel title="Platform activity" contentClassName="p-0">
                {data.activity.length ? (
                  <ul className="max-h-[500px] divide-y divide-slate-100 overflow-y-auto">
                    {data.activity.map((item) => (
                      <li key={item.id} className="px-5 py-3">
                        <p className="text-sm font-medium">{humanize(item.action)}</p>
                        <p className="mt-1 text-xs break-all text-slate-500">{userLabel(item.user_id)} · {formatDate(item.created_at, true)}</p>
                      </li>
                    ))}
                  </ul>
                ) : <p className="p-5 text-sm text-slate-500">No platform activity recorded.</p>}
              </Panel>
            </div>
          </div>
        )}
      </Resource>
    </>
  );
}

export function AdminUsageTable({ items }: { items: AdminUsage["items"] }) {
  if (!items.length) return <EmptyState icon={Users} title="No users" compact />;
  return (
    <Table>
      <THead><TR><TH>User</TH><TH>AI calls</TH><TH>Input tokens</TH><TH>Output tokens</TH><TH>Estimated cost</TH></TR></THead>
      <TBody>
        {items.map((item) => (
          <TR key={item.user_id}>
            <TD className="break-all">{item.email}</TD>
            <TD>{formatNumber(item.calls)}</TD>
            <TD>{formatNumber(item.input_tokens)}</TD>
            <TD>{formatNumber(item.output_tokens)}</TD>
            <TD>{formatMoney(item.estimated_cost_usd, "USD", true)}</TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}
