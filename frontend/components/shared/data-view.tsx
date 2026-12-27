import * as React from "react";
import { ExternalLink } from "lucide-react";
import { cn, humanize, safeUrl } from "@/lib/utils";

export function DataView({ value, depth = 0 }: { value: unknown; depth?: number }) {
  if (value === null || value === undefined || value === "") {
    return <span className="text-sm text-slate-400">None recorded</span>;
  }
  if (typeof value === "boolean") return <span className="text-sm">{value ? "Yes" : "No"}</span>;
  if (typeof value === "number") return <span className="text-sm tabular-nums">{value}</span>;
  if (typeof value === "string") {
    const url = /^https?:\/\//i.test(value) ? safeUrl(value) : null;
    if (url) return <ExternalSource url={url}>{value}</ExternalSource>;
    return <p className="text-sm leading-relaxed whitespace-pre-wrap break-words text-slate-700">{value}</p>;
  }
  if (depth > 8) {
    return <pre className="overflow-x-auto text-xs whitespace-pre-wrap">{JSON.stringify(value, null, 2)}</pre>;
  }
  if (Array.isArray(value)) {
    if (!value.length) return <span className="text-sm text-slate-400">None recorded</span>;
    const primitive = value.every((item) => item === null || ["string", "number", "boolean"].includes(typeof item));
    if (primitive) {
      return (
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700 marker:text-slate-400">
          {value.map((item, index) => (
            <li key={index}>
              <DataView value={item} depth={depth + 1} />
            </li>
          ))}
        </ul>
      );
    }
    return (
      <div className="space-y-3">
        {value.map((item, index) => (
          <div key={index} className="rounded-lg border border-slate-200 bg-slate-50/50 p-3">
            <DataView value={item} depth={depth + 1} />
          </div>
        ))}
      </div>
    );
  }
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).filter(
      ([key]) => key !== "fingerprint" && !key.startsWith("_"),
    );
    if (!entries.length) return <span className="text-sm text-slate-400">None recorded</span>;
    return (
      <dl className="space-y-4">
        {entries.map(([key, item]) => (
          <div key={key}>
            <dt className="mb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">{humanize(key)}</dt>
            <dd>
              <DataView value={item} depth={depth + 1} />
            </dd>
          </div>
        ))}
      </dl>
    );
  }
  return null;
}

export function BulletList({ items, empty = "None recorded." }: { items?: unknown[] | null; empty?: string }) {
  if (!items?.length) return <p className="text-sm text-slate-400">{empty}</p>;
  return (
    <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-700 marker:text-slate-400">
      {items.map((item, index) => (
        <li key={index} className="break-words whitespace-pre-wrap">
          {typeof item === "string" || typeof item === "number" ? item : <DataView value={item} />}
        </li>
      ))}
    </ul>
  );
}

export function TextBlock({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("text-sm leading-7 whitespace-pre-wrap break-words text-slate-700", className)}>{children}</div>;
}

export function ExternalSource({ url, children }: { url?: string | null; children: React.ReactNode }) {
  const safe = safeUrl(url);
  if (!safe) return <span>{children}</span>;
  return (
    <a
      href={safe}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex max-w-full items-center gap-1 font-medium break-all text-indigo-600 hover:text-indigo-800 hover:underline"
    >
      {children}
      <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

export function Disclosure({
  title,
  children,
  defaultOpen = false,
  className,
}: {
  title: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
  className?: string;
}) {
  return (
    <details open={defaultOpen || undefined} className={cn("group rounded-lg border border-slate-200 bg-white", className)}>
      <summary className="cursor-pointer rounded-lg px-4 py-3 text-sm font-medium text-slate-800 hover:bg-slate-50">
        {title}
      </summary>
      <div className="border-t border-slate-100 p-4">{children}</div>
    </details>
  );
}
