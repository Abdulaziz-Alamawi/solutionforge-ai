"use client";

import { useState, type FormEvent } from "react";
import { useApi } from "@/hooks/use-api";
import { patch } from "@/services/api";
import type { PlatformConfig } from "@/types/admin";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Switch } from "@/components/ui/form";
import { Alert } from "@/components/ui/feedback";
import { ErrorState, PageHeader, Resource } from "@/components/shared/resource";
import { ConfirmDialog, useAction } from "@/components/shared/actions";
import { HealthPanel } from "./admin-overview";

type NumericKey = Exclude<keyof PlatformConfig, "registration_enabled" | "ai_paused">;

interface SettingField {
  key: NumericKey;
  label: string;
  min: number;
  max?: number;
  step?: string;
  positive?: boolean;
  hint?: string;
}

const groups: { title: string; description: string; fields: SettingField[] }[] = [
  {
    title: "Default trial",
    description: "Defaults applied to new users. Adjust existing users individually on the Trials page.",
    fields: [
      { key: "trial_days", label: "Trial duration (days)", min: 1, max: 3650 },
      { key: "trial_projects", label: "Projects per user", min: 0, max: 10000 },
      { key: "trial_analyses", label: "RFP analyses per user", min: 0, max: 10000 },
    ],
  },
  {
    title: "Spending limits",
    description: "Estimated AI costs in USD. Actual provider billing may differ.",
    fields: [
      { key: "workflow_cost_limit_usd", label: "Per workflow (USD)", min: 0, max: 10000, step: "any", positive: true },
      { key: "project_cost_limit_usd", label: "Per project (USD)", min: 0, max: 10000, step: "any", positive: true },
      { key: "user_cost_limit_usd", label: "Default per user (USD)", min: 0, max: 100000, step: "any", positive: true },
      { key: "global_cost_limit_usd", label: "Global total (USD)", min: 0, max: 1000000, step: "any", positive: true },
      { key: "global_daily_cost_limit_usd", label: "Global daily (USD)", min: 0, max: 1000000, step: "any", positive: true },
      { key: "user_token_limit", label: "Default tokens per user", min: 1 },
    ],
  },
  {
    title: "Workflow and quality limits",
    description: "Control execution time, revisions, and the minimum quality score.",
    fields: [
      { key: "max_revisions", label: "Maximum revisions", min: 0, max: 5 },
      { key: "max_agent_executions", label: "Maximum agent executions per workflow", min: 1, max: 500 },
      { key: "max_workflow_seconds", label: "Maximum workflow duration (seconds)", min: 10, max: 86400 },
      { key: "qa_min_score", label: "Minimum quality score", min: 0, max: 100, step: "any" },
    ],
  },
];

export function PlatformSettingsPage() {
  const query = useApi<PlatformConfig>("/admin/settings");
  return (
    <>
      <PageHeader eyebrow="Administration" title="Platform settings" description="Control registration, AI processing, default trials, and spending limits." />
      <div className="space-y-6">
        <Resource query={query}>{(data) => <SettingsForm saved={data} />}</Resource>
        <HealthPanel />
      </div>
    </>
  );
}

function SettingsForm({ saved }: { saved: PlatformConfig }) {
  const [values, setValues] = useState<Record<NumericKey, string>>(() => toValues(saved));
  const [confirm, setConfirm] = useState<"registration_enabled" | "ai_paused" | null>(null);
  const action = useAction();
  const [dirty, setDirty] = useState(false);

  const [previous, setPrevious] = useState({ saved, dirty });
  if (previous.saved !== saved || previous.dirty !== dirty) {
    setPrevious({ saved, dirty });
    if (!dirty) setValues(toValues(saved));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const changes: Partial<PlatformConfig> = {};
    for (const field of groups.flatMap((group) => group.fields)) {
      const raw = values[field.key];
      const value = Number(raw);
      if (
        raw.trim() === "" || !Number.isFinite(value) || value < field.min ||
        (field.max !== undefined && value > field.max) ||
        (field.positive && value <= 0) ||
        (field.step !== "any" && !Number.isInteger(value))
      ) {
        action.setError(new Error(`Enter a valid value for ${field.label.toLowerCase()}.`));
        return;
      }
      if (value !== saved[field.key]) changes[field.key] = value;
    }
    if (!Object.keys(changes).length) {
      setDirty(false);
      return;
    }
    const result = await action.run(() => patch<PlatformConfig>("/admin/settings", changes), "Platform settings saved.");
    if (result.ok) setDirty(false);
  }

  return (
    <div className="space-y-6">
      <Panel title="Access and availability">
        <div className="divide-y divide-slate-100">
          <div className="flex items-center justify-between gap-4 pb-4">
            <div>
              <h3 className="text-sm font-medium">Allow new registrations</h3>
              <p className="mt-1 text-sm text-slate-500">Let new users create standard accounts.</p>
            </div>
            <Switch label="Allow new registrations" checked={saved.registration_enabled} onCheckedChange={() => setConfirm("registration_enabled")} />
          </div>
          <div className="flex items-center justify-between gap-4 pt-4">
            <div>
              <h3 className="text-sm font-medium">Pause all AI processing</h3>
              <p className="mt-1 text-sm text-slate-500">Stop AI processing for every user on the platform.</p>
            </div>
            <Switch label="Pause all AI processing" checked={saved.ai_paused} onCheckedChange={() => setConfirm("ai_paused")} />
          </div>
        </div>
        {saved.ai_paused && <Alert tone="warning" className="mt-4">AI processing is currently paused across the platform.</Alert>}
      </Panel>

      <form onSubmit={save} className="space-y-6">
        {groups.map((group) => (
          <Panel key={group.title} title={group.title} description={group.description}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {group.fields.map((field) => (
                <Field key={field.key} label={field.label} hint={field.hint}>
                  <Input
                    type="number"
                    required
                    min={field.min}
                    max={field.max}
                    step={field.step || "1"}
                    value={values[field.key]}
                    onChange={(e) => {
                      setDirty(true);
                      setValues((current) => ({ ...current, [field.key]: e.target.value }));
                    }}
                  />
                </Field>
              ))}
            </div>
          </Panel>
        ))}
        <ErrorState error={action.error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={!dirty || action.pending} onClick={() => { setValues(toValues(saved)); setDirty(false); }}>Reset changes</Button>
          <Button type="submit" loading={action.pending} disabled={!dirty}>Save settings</Button>
        </div>
      </form>

      {confirm && (
        <ConfirmDialog
          open
          onOpenChange={(open) => { if (!open) setConfirm(null); }}
          title={
            confirm === "registration_enabled"
              ? saved.registration_enabled ? "Disable registrations?" : "Enable registrations?"
              : saved.ai_paused ? "Resume AI processing?" : "Pause AI processing?"
          }
          description={
            confirm === "registration_enabled"
              ? saved.registration_enabled ? "New users will no longer be able to register." : "New users will be able to create standard accounts."
              : saved.ai_paused ? "Users will be able to run AI workflows again, subject to their limits." : "AI processing will stop for all users."
          }
          confirmLabel="Confirm"
          destructive={confirm === "ai_paused" ? !saved.ai_paused : saved.registration_enabled}
          onConfirm={() => patch("/admin/settings", { [confirm]: !saved[confirm] })}
        />
      )}
    </div>
  );
}

function toValues(config: PlatformConfig): Record<NumericKey, string> {
  const result = {} as Record<NumericKey, string>;
  for (const group of groups) {
    for (const field of group.fields) result[field.key] = String(config[field.key]);
  }
  return result;
}
