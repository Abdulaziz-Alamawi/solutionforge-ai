"use client";

import { useState, type FormEvent } from "react";
import { patch } from "@/services/api";
import type { Trial } from "@/types/api";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import { Alert, StatusBadge } from "@/components/ui/feedback";
import { ErrorState } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { formatDate } from "@/lib/utils";

export function TrialEditor({ userId, email, trial, onClose }: { userId: string; email: string; trial: Trial; onClose: () => void }) {
  const [limits, setLimits] = useState({
    projects: String(trial.projects.limit),
    analyses: String(trial.analyses.limit),
    cost_usd: String(trial.cost.limit),
    tokens: String(trial.tokens.limit),
  });
  const [duration, setDuration] = useState<"keep" | "extend" | "expire">("keep");
  const [days, setDays] = useState("14");
  const action = useAction();

  async function save(event: FormEvent) {
    event.preventDefault();
    const body: Record<string, number | boolean> = {};
    const original = {
      projects: trial.projects.limit,
      analyses: trial.analyses.limit,
      cost_usd: trial.cost.limit,
      tokens: trial.tokens.limit,
    };
    for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
      const value = Number(limits[key]);
      if (limits[key].trim() === "" || !Number.isFinite(value) || value < 0) {
        action.setError(new Error("Enter a valid non-negative value for every limit."));
        return;
      }
      if (value !== original[key]) body[key] = value;
    }
    if (duration === "extend") {
      const value = Number(days);
      if (!Number.isInteger(value) || value < 1 || value > 3650) {
        action.setError(new Error("Enter an extension between 1 and 3,650 days."));
        return;
      }
      body.extend_days = value;
    }
    if (duration === "expire") body.expire_now = true;
    if (!Object.keys(body).length) {
      onClose();
      return;
    }
    const result = await action.run(() => patch(`/admin/trials/${userId}`, body), "Trial updated.");
    if (result.ok) onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !action.pending) onClose(); }} title="Manage trial" description={email}>
      <form onSubmit={save} className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3 text-sm">
          <StatusBadge status={trial.status} />
          <span className="text-slate-600">Expires {formatDate(trial.expires_at, true)}</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Project limit"><Input type="number" required min={0} max={10000} step={1} value={limits.projects} onChange={(e) => setLimits({ ...limits, projects: e.target.value })} /></Field>
          <Field label="Analysis limit"><Input type="number" required min={0} max={10000} step={1} value={limits.analyses} onChange={(e) => setLimits({ ...limits, analyses: e.target.value })} /></Field>
          <Field label="AI cost limit (USD)"><Input type="number" required min={0} max={100000} step="any" value={limits.cost_usd} onChange={(e) => setLimits({ ...limits, cost_usd: e.target.value })} /></Field>
          <Field label="Token limit"><Input type="number" required min={0} max={1000000000} step={1} value={limits.tokens} onChange={(e) => setLimits({ ...limits, tokens: e.target.value })} /></Field>
        </div>
        <Field label="Trial duration">
          <Select value={duration} onChange={(e) => setDuration(e.target.value as typeof duration)}>
            <option value="keep">Keep current expiration</option>
            <option value="extend">Extend trial</option>
            <option value="expire">Expire trial immediately</option>
          </Select>
        </Field>
        {duration === "extend" && (
          <Field label="Additional days" hint="Added to the current expiration date, or to today if the trial has already expired.">
            <Input type="number" required min={1} max={3650} step={1} value={days} onChange={(e) => setDays(e.target.value)} />
          </Field>
        )}
        {duration === "expire" && <Alert tone="warning">The user will immediately lose access to features that require an active trial.</Alert>}
        <ErrorState error={action.error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={action.pending} onClick={onClose}>Cancel</Button>
          <Button type="submit" variant={duration === "expire" ? "destructive" : "default"} loading={action.pending}>Save trial</Button>
        </div>
      </form>
    </Dialog>
  );
}
