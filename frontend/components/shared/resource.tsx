"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight, RefreshCw, type LucideIcon } from "lucide-react";
import { Alert, Skeleton } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ApiError } from "@/services/api";
import { cn, errorMessage } from "@/lib/utils";

export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="space-y-4">
      <span className="sr-only">Loading…</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="rounded-xl border border-slate-200 bg-white p-5">
          <Skeleton className="mb-3 h-4 w-1/3" />
          <Skeleton className="mb-2 h-3 w-full" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      ))}
    </div>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => unknown }) {
  if (!error) return null;
  return (
    <Alert tone="danger" title="Unable to complete this request">
      <p>{errorMessage(error)}</p>
      {error instanceof ApiError && error.requestId && (
        <p className="mt-1 text-xs opacity-75">Reference: {error.requestId}</p>
      )}
      {retry && (
        <Button variant="outline" size="sm" className="mt-3" onClick={() => void retry()}>
          <RefreshCw /> Try again
        </Button>
      )}
    </Alert>
  );
}

export function Resource<T>({
  query,
  children,
}: {
  query: { data: T | undefined; error: Error | null; loading: boolean; reload: () => unknown };
  children: (data: T) => React.ReactNode;
}) {
  if (query.data === undefined) {
    if (query.error) return <ErrorState error={query.error} retry={query.reload} />;
    return <Loading />;
  }
  return (
    <>
      {query.error && (
        <div className="mb-4">
          <ErrorState error={query.error} retry={query.reload} />
        </div>
      )}
      {children(query.data)}
    </>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  eyebrow?: string;
}) {
  return (
    <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div className="min-w-0">
        {eyebrow && <p className="mb-2 text-xs font-semibold tracking-wider text-indigo-600 uppercase">{eyebrow}</p>}
        <h1 className="text-2xl font-semibold tracking-tight break-words text-slate-950 sm:text-[28px]">{title}</h1>
        {description && <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  icon: Icon,
  detail,
  className,
}: {
  label: string;
  value: React.ReactNode;
  icon: LucideIcon;
  detail?: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("p-5", className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <div className="rounded-lg bg-slate-50 p-2 text-slate-500">
          <Icon className="size-4" aria-hidden="true" />
        </div>
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-950 tabular-nums">{value}</p>
      {detail && <div className="mt-1 text-xs text-slate-500">{detail}</div>}
    </Card>
  );
}

export function Pagination({
  offset,
  limit,
  total,
  count,
  onChange,
}: {
  offset: number;
  limit: number;
  total?: number;
  count: number;
  onChange: (offset: number) => void;
}) {
  const hasNext = total !== undefined ? offset + count < total : count === limit;
  if (offset === 0 && !hasNext) return null;
  return (
    <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
      <p className="text-xs text-slate-500">
        {count ? `${offset + 1}–${offset + count}` : "0"}
        {total !== undefined ? ` of ${total}` : ""}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))}>
          <ChevronLeft /> Previous
        </Button>
        <Button variant="outline" size="sm" disabled={!hasNext} onClick={() => onChange(offset + limit)}>
          Next <ChevronRight />
        </Button>
      </div>
    </div>
  );
}
