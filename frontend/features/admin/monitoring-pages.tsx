"use client";

import { useState } from "react";
import { Bot, Gauge, RefreshCw, ShieldCheck } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { patch } from "@/services/api";
import type { AdminDashboard, AdminUsage, AuditLog } from "@/types/admin";
import type { Agent, Items, Trial } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select, Switch } from "@/components/ui/form";
import { Badge, EmptyState, StatusBadge } from "@/components/ui/feedback";
import { THead, Table, TBody, TD, TH, TR  } from "@/components/ui/table";
import { ErrorState, PageHeader, Resource } from "@/components/shared/resource";
import { ConfirmDialog, useAction } from "@/components/shared/actions";
import { DataView, Disclosure } from "@/components/shared/data-view";
import { UsageChart } from "@/components/shared/charts";
import { TrialEditor } from "./trial-editor";
import { AdminUsageTable } from "./admin-overview";
import { formatDate, formatMoney, formatNumber, humanize } from "@/lib/utils";

type TrialRow = Trial & { user_id: string; email: string };

export function AdminTrialsPage() {
  const query = useApi<Items<TrialRow>>("/admin/trials");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [selected, setSelected] = useState<TrialRow | null>(null);

  return (
    <>
      <PageHeader eyebrow="Administration" title="Trials" description="Extend or expire trials and adjust individual user allowances. The latest 200 registered users are shown." />
      <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
        <Input aria-label="Search trials by email" placeholder="Search by email address" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select aria-label="Filter by trial status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All trial statuses</option>
          <option value="active">Active</option>
          <option value="expired">Expired</option>
          <option value="pending">Pending</option>
          <option value="missing">Missing</option>
        </Select>
      </div>
      <Resource query={query}>
        {(data) => {
          const filtered = data.items.filter((item) =>
            item.email.toLowerCase().includes(search.trim().toLowerCase()) && (!status || item.status === status),
          );
          return (
            <Panel title={`Trials (${filtered.length})`} contentClassName="p-0">
              {filtered.length ? (
                <Table>
                  <THead><TR><TH>User</TH><TH>Status</TH><TH>Expires</TH><TH>Projects</TH><TH>Analyses</TH><TH>AI cost</TH><TH>Tokens</TH><TH>Actions</TH></TR></THead>
                  <TBody>
                    {filtered.map((trial) => (
                      <TR key={trial.user_id}>
                        <TD className="min-w-48 break-all">{trial.email}</TD>
                        <TD><StatusBadge status={trial.status} /></TD>
                        <TD className="whitespace-nowrap">{formatDate(trial.expires_at)}</TD>
                        <TD>{trial.projects.used} / {trial.projects.limit}</TD>
                        <TD>{trial.analyses.used} / {trial.analyses.limit}</TD>
                        <TD className="whitespace-nowrap">{formatMoney(trial.cost.used, "USD", true)} / {formatMoney(trial.cost.limit)}</TD>
                        <TD className="whitespace-nowrap">{formatNumber(trial.tokens.used)} / {formatNumber(trial.tokens.limit)}</TD>
                        <TD><Button size="sm" variant="outline" onClick={() => setSelected(trial)}><Gauge /> Manage</Button></TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              ) : <EmptyState icon={Gauge} title="No matching trials" compact />}
            </Panel>
          );
        }}
      </Resource>
      {selected && <TrialEditor userId={selected.user_id} email={selected.email} trial={selected} onClose={() => setSelected(null)} />}
    </>
  );
}

export function AdminUsagePage() {
  const query = useApi<AdminUsage>("/admin/usage", 30000);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("cost");

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Usage monitoring"
        description="Costs are estimates calculated by SolutionForge AI. Actual charges are determined by the AI provider's billing."
        actions={<Button variant="outline" onClick={() => void query.reload()}><RefreshCw /> Refresh</Button>}
      />
      <Resource query={query}>
        {(data) => {
          const filtered = data.items
            .filter((item) => item.email.toLowerCase().includes(search.trim().toLowerCase()))
            .sort((a, b) => {
              if (sort === "calls") return b.calls - a.calls;
              if (sort === "tokens") return b.input_tokens + b.output_tokens - (a.input_tokens + a.output_tokens);
              if (sort === "email") return a.email.localeCompare(b.email);
              return b.estimated_cost_usd - a.estimated_cost_usd;
            });
          return (
            <div className="space-y-6">
              <div className="grid gap-6 xl:grid-cols-2">
                <Panel title="Daily estimated cost" description="Last 14 days, UTC.">
                  <UsageChart currency label="Estimated cost" data={data.daily.map((day) => ({ name: day.date.slice(5), value: day.estimated_cost_usd }))} />
                </Panel>
                <Panel title="Daily AI calls" description="Last 14 days, UTC.">
                  <UsageChart label="AI calls" data={data.daily.map((day) => ({ name: day.date.slice(5), value: day.calls }))} />
                </Panel>
              </div>
              <Panel
                title="Usage by user"
                contentClassName="p-0"
                action={
                  <>
                    <Input aria-label="Search usage by email" placeholder="Search by email" className="w-56" value={search} onChange={(e) => setSearch(e.target.value)} />
                    <Select aria-label="Sort usage" className="w-40" value={sort} onChange={(e) => setSort(e.target.value)}>
                      <option value="cost">Highest cost</option>
                      <option value="tokens">Most tokens</option>
                      <option value="calls">Most calls</option>
                      <option value="email">Email</option>
                    </Select>
                  </>
                }
              >
                <AdminUsageTable items={filtered} />
              </Panel>
            </div>
          );
        }}
      </Resource>
    </>
  );
}

export function AdminAgentsPage() {
  const query = useApi<Items<Agent>>("/agents");
  const [pending, setPending] = useState<Agent | null>(null);
  const action = useAction();

  return (
    <>
      <PageHeader eyebrow="Administration" title="Agents" description="Enable or disable specialist and research agents. Core workflow agents remain enabled." />
      <ErrorState error={action.error} />
      <Resource query={query}>
        {(data) => (
          <Panel title={`Agents (${data.items.length})`} contentClassName="p-0">
            {data.items.length ? (
              <Table>
                <THead><TR><TH>Agent</TH><TH>Stage</TH><TH>Status</TH><TH>Enabled</TH></TR></THead>
                <TBody>
                  {data.items.map((agent) => {
                    const configurable = ["specialists", "research"].includes(agent.stage);
                    return (
                      <TR key={agent.key}>
                        <TD className="min-w-64"><p className="font-medium text-slate-900">{agent.name}</p><p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500">{agent.responsibility}</p></TD>
                        <TD>{humanize(agent.stage)}</TD>
                        <TD><Badge tone={agent.enabled ? "success" : "neutral"}>{agent.enabled ? "Enabled" : "Disabled"}</Badge></TD>
                        <TD>
                          <Switch
                            label={`${agent.name} enabled`}
                            checked={agent.enabled}
                            disabled={!configurable || action.pending}
                            onCheckedChange={() => setPending(agent)}
                          />
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            ) : <EmptyState icon={Bot} title="No agents available" compact />}
          </Panel>
        )}
      </Resource>
      {pending && (
        <ConfirmDialog
          open
          onOpenChange={(open) => { if (!open) setPending(null); }}
          title={`${pending.enabled ? "Disable" : "Enable"} ${pending.name}?`}
          description={pending.enabled ? "Disabling this agent can cause running workflows that need it to fail." : "The orchestrator will be able to select this agent for workflows."}
          confirmLabel={pending.enabled ? "Disable agent" : "Enable agent"}
          destructive={pending.enabled}
          onConfirm={() => patch(`/admin/agents/${encodeURIComponent(pending.key)}`, { enabled: !pending.enabled })}
        />
      )}
    </>
  );
}

export function AdminAuditPage() {
  const audit = useApi<Items<AuditLog>>("/admin/audit");
  const dashboard = useApi<AdminDashboard>("/admin/dashboard");
  const usage = useApi<AdminUsage>("/admin/usage");
  const [search, setSearch] = useState("");
  const emails = new Map((usage.data?.items || []).map((item) => [item.user_id, item.email]));
  const label = (id: string | null) => id ? emails.get(id) || id : "System";

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Audit & Activity"
        description="Review administrative changes and recent platform activity."
        actions={<Button variant="outline" onClick={() => { void audit.reload(); void dashboard.reload(); }}><RefreshCw /> Refresh</Button>}
      />
      <div className="space-y-6">
        <Resource query={audit}>
          {(data) => {
            const term = search.toLowerCase().trim();
            const filtered = data.items.filter((item) =>
              !term || `${item.action} ${item.target_type} ${item.target_id} ${label(item.admin_id)} ${label(item.target_id)}`.toLowerCase().includes(term),
            );
            return (
              <Panel
                title="Administrator audit log"
                description="The latest 100 administrative actions."
                action={<Input aria-label="Search audit log" placeholder="Search audit log" className="w-64" value={search} onChange={(e) => setSearch(e.target.value)} />}
              >
                {filtered.length ? (
                  <div className="space-y-3">
                    {filtered.map((item) => (
                      <Disclosure
                        key={item.id}
                        title={
                          <span className="flex flex-wrap justify-between gap-2">
                            <span>{humanize(item.action)}</span>
                            <span className="text-xs font-normal text-slate-500">{formatDate(item.created_at, true)}</span>
                          </span>
                        }
                      >
                        <div className="space-y-3 text-sm">
                          <p className="break-all"><span className="text-slate-500">Administrator:</span> {label(item.admin_id)}</p>
                          <p className="break-all"><span className="text-slate-500">Target:</span> {humanize(item.target_type)} · {item.target_type === "user" ? label(item.target_id) : item.target_id}</p>
                          <DataView value={item.details} />
                        </div>
                      </Disclosure>
                    ))}
                  </div>
                ) : <EmptyState icon={ShieldCheck} title="No matching audit entries" compact />}
              </Panel>
            );
          }}
        </Resource>
        <Resource query={dashboard}>
          {(data) => (
            <Panel title="Platform activity" contentClassName="p-0">
              {data.activity.length ? (
                <Table>
                  <THead><TR><TH>Date</TH><TH>User</TH><TH>Action</TH></TR></THead>
                  <TBody>
                    {data.activity.map((item) => (
                      <TR key={item.id}>
                        <TD className="whitespace-nowrap">{formatDate(item.created_at, true)}</TD>
                        <TD className="break-all">{label(item.user_id)}</TD>
                        <TD>{humanize(item.action)}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              ) : <p className="p-5 text-sm text-slate-500">No platform activity recorded.</p>}
            </Panel>
          )}
        </Resource>
      </div>
    </>
  );
}
