"use client";

import { useState } from "react";
import { Download, Eye, ListChecks, Pencil, Plus, Trash2 } from "lucide-react";
import { useProject } from "@/features/projects/project-context";
import { useApi } from "@/hooks/use-api";
import { put } from "@/services/api";
import type { BOMItem, BOMResponse, BOMSummary, CostTotals, CurrencyCostSummary } from "@/types/deliverables";
import { currencyLabel } from "@/features/projects/project-fields";
import type { WorkflowDetail } from "@/types/api";
import { Card, Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Alert, Badge, EmptyState, StatusBadge } from "@/components/ui/feedback";
import { THead, Table, TBody, TD, TH, TR  } from "@/components/ui/table";
import { Resource } from "@/components/shared/resource";
import { ConfirmButton, DownloadButton } from "@/components/shared/actions";
import { BulletList, DataView } from "@/components/shared/data-view";
import { BOMEditor, bomInput } from "./bom-editor";
import { formatMoney, formatNumber, humanize } from "@/lib/utils";

const totalLabels: [keyof CostTotals, string][] = [
  ["one_time", "One-time costs"],
  ["recurring_annual", "Annual recurring costs"],
  ["capex", "CAPEX"],
  ["opex_one_time", "One-time OPEX"],
  ["opex_annual", "Annual OPEX"],
  ["implementation", "Implementation costs"],
  ["first_year", "First-year total"],
];

function currencyGroups(summary: BOMSummary): [string, CurrencyCostSummary][] {
  if (summary.totals_by_currency && Object.keys(summary.totals_by_currency).length) {
    return Object.entries(summary.totals_by_currency);
  }
  return [[summary.currency, {
    totals: summary.totals,
    optional_totals: summary.optional_totals,
    by_price_status: summary.by_price_status,
  }]];
}

export function priceLabel(status: string) {
  if (status === "verified") return "Verified price";
  if (status === "unavailable") return "Price unavailable";
  return humanize(status);
}

export function BOMTab() {
  const { project, editable, workflows } = useProject();
  const query = useApi<BOMResponse>(`/projects/${project.id}/bom`);
  const [editing, setEditing] = useState<{ index: number | null; bom: BOMResponse } | null>(null);
  const [viewing, setViewing] = useState<BOMItem | null>(null);
  const latest = workflows[0];
  const workflow = useApi<WorkflowDetail>(latest ? `/workflows/${latest.id}` : null);

  return (
    <Resource query={query}>
      {(bom) => {
        const { summary } = bom;
        const groups = currencyGroups(summary);
        const costs = workflow.data?.agent_results.cost_estimation;
        return (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold">Bill of materials</h2>
                <StatusBadge status={summary.status} />
              </div>
              <div className="flex flex-wrap items-start gap-2">
                <DownloadButton path={`/projects/${project.id}/exports/xlsx`} filename={`solutionforge-${project.id.slice(0, 8)}.xlsx`} disabled={!bom.items.length}><Download /> XLSX</DownloadButton>
                <DownloadButton path={`/projects/${project.id}/exports/csv`} filename={`solutionforge-${project.id.slice(0, 8)}.csv`} disabled={!bom.items.length}><Download /> CSV</DownloadButton>
                <Button size="sm" disabled={!editable || bom.items.length >= 500} onClick={() => setEditing({ index: null, bom })}><Plus /> Add item</Button>
              </div>
            </div>

            <Alert tone={summary.status === "verified" ? "info" : "warning"} title={summary.status === "incomplete" ? "Incomplete cost estimate" : "Cost estimate"}>
              {summary.disclaimer}
              {summary.missing_prices > 0 && ` ${summary.missing_prices} ${summary.missing_prices === 1 ? "item requires" : "items require"} a quotation.`}
            </Alert>

            {groups.map(([currency, group]) => (
              <section key={currency} className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-700">{currencyLabel(currency)}</h3>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  {totalLabels.map(([key, label]) => (
                    <Card key={key} className={key === "first_year" ? "border-indigo-200 bg-indigo-50/60 p-4" : "p-4"}>
                      <p className="text-xs font-medium text-slate-500">{label}</p>
                      <p className="mt-2 text-lg font-semibold break-words text-slate-950 tabular-nums">{group.totals[key] === null ? "Quotation required" : formatMoney(group.totals[key], currency)}</p>
                    </Card>
                  ))}
                </div>
              </section>
            ))}

            <Panel title={`Line items (${bom.items.length})`} description="Optional components are excluded from the main totals." contentClassName="p-0">
              {bom.items.length ? (
                <Table>
                  <THead>
                    <TR>
                      <TH>#</TH><TH>Product</TH><TH>Quantity</TH><TH>Unit price</TH><TH>Extended price</TH><TH>Price status</TH><TH>Cost type</TH><TH><span className="sr-only">Actions</span></TH>
                    </TR>
                  </THead>
                  <TBody>
                    {bom.items.map((item, index) => (
                      <TR key={`${item.item_number}-${index}`}>
                        <TD>{item.item_number}</TD>
                        <TD className="min-w-52">
                          <p className="font-medium text-slate-900">{item.product || item.description || "Unnamed item"}</p>
                          <p className="mt-1 text-xs text-slate-500">{[item.vendor, item.category].filter(Boolean).join(" · ")}</p>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {item.optional && <Badge>Optional</Badge>}
                            {item.is_implementation && <Badge tone="info">Implementation</Badge>}
                          </div>
                        </TD>
                        <TD className="whitespace-nowrap">{item.quantity === null ? <span className="text-amber-700">Missing</span> : `${formatNumber(item.quantity)} ${item.unit}`}</TD>
                        <TD className="whitespace-nowrap tabular-nums">{item.unit_price === null ? "—" : formatMoney(item.unit_price, item.currency)}</TD>
                        <TD className="whitespace-nowrap tabular-nums">{item.extended_price === null ? <span className="text-amber-700">Not calculated</span> : formatMoney(item.extended_price, item.currency)}</TD>
                        <TD><StatusBadge status={item.price_status} label={priceLabel(item.price_status)} /></TD>
                        <TD className="whitespace-nowrap text-xs">
                          {humanize(item.cost_type)}{item.recurrence !== "none" ? ` · ${humanize(item.recurrence)}` : ""}
                          <span className="mt-1 block text-slate-500">{item.expense_type}</span>
                        </TD>
                        <TD>
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="icon" aria-label={`View item ${item.item_number}`} onClick={() => setViewing(item)}><Eye /></Button>
                            <Button variant="ghost" size="icon" disabled={!editable} aria-label={`Edit item ${item.item_number}`} onClick={() => setEditing({ index, bom })}><Pencil /></Button>
                            <ConfirmButton
                              variant="ghost"
                              size="icon"
                              disabled={!editable}
                              aria-label={`Remove item ${item.item_number}`}
                              title="Remove BOM item?"
                              description={`Remove ${item.product || item.description || `item ${item.item_number}`} and recalculate the bill of materials?`}
                              confirmLabel="Remove item"
                              destructive
                              onConfirm={() => put(`/projects/${project.id}/bom`, { items: bom.items.filter((_, i) => i !== index).map(bomInput) })}
                            >
                              <Trash2 className="text-red-600" />
                            </ConfirmButton>
                          </div>
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              ) : (
                <EmptyState icon={ListChecks} title="No bill of materials" description="Continue the analyzed RFP case to estimate costs, or add cost items manually." compact />
              )}
            </Panel>

            {summary.issues.length > 0 && (
              <Panel title={`Validation findings (${summary.issues.length})`} contentClassName="p-0">
                <Table>
                  <THead><TR><TH>Item</TH><TH>Severity</TH><TH>Finding</TH></TR></THead>
                  <TBody>
                    {summary.issues.map((issue, index) => (
                      <TR key={index}>
                        <TD>{issue.item_number ?? "—"}</TD>
                        <TD><StatusBadge status={issue.severity} /></TD>
                        <TD>{issue.message}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </Panel>
            )}

            {bom.items.length > 0 && groups.map(([currency, group]) => (
              <div key={currency} className="grid gap-5 lg:grid-cols-2">
                <Panel title={`First-year costs by price status · ${currency}`} description="Required components only. This currency is not converted.">
                  {Object.keys(group.by_price_status).length ? (
                    <dl className="space-y-3">
                      {Object.entries(group.by_price_status).map(([status, value]) => (
                        <div key={status} className="flex items-center justify-between gap-3 text-sm">
                          <dt><StatusBadge status={status} label={priceLabel(status)} /></dt>
                          <dd className="font-medium tabular-nums">{formatMoney(value, currency)}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : <p className="text-sm text-slate-500">No calculated {currency} costs are available.</p>}
                </Panel>
                <Panel title={`Optional components · ${currency}`} description="Calculated separately from required costs.">
                  <dl className="space-y-3 text-sm">
                    {(["one_time", "recurring_annual", "first_year"] as const).map((key) => (
                      <div key={key} className="flex justify-between gap-3">
                        <dt className="text-slate-600">{totalLabels.find(([name]) => name === key)?.[1]}</dt>
                        <dd className="font-medium tabular-nums">{group.optional_totals[key] === null ? "Quotation required" : formatMoney(group.optional_totals[key], currency)}</dd>
                      </div>
                    ))}
                  </dl>
                </Panel>
              </div>
            ))}

            {costs && (
              <Panel title="Cost assumptions recorded by AI">
                <div className="grid gap-5 lg:grid-cols-2">
                  {["licensing_assumptions", "implementation_cost_assumptions", "commercial_assumptions", "missing_information"].map((key) => (
                    <div key={key}>
                      <h3 className="mb-2 text-sm font-semibold">{humanize(key)}</h3>
                      <BulletList items={Array.isArray(costs[key]) ? costs[key] as unknown[] : []} />
                    </div>
                  ))}
                </div>
              </Panel>
            )}

            {editing && <BOMEditor projectId={project.id} currency={project.currency} bom={editing.bom} index={editing.index} onClose={() => setEditing(null)} />}
            {viewing && (
              <Dialog open onOpenChange={(open) => { if (!open) setViewing(null); }} title={viewing.product || `Item ${viewing.item_number}`} description="Complete bill of materials item.">
                <DataView value={{
                  ...viewing,
                  unit_price: viewing.unit_price === null ? "Price unavailable; quotation required" : formatMoney(viewing.unit_price, viewing.currency),
                  extended_price: viewing.extended_price === null ? "Not calculated" : formatMoney(viewing.extended_price, viewing.currency),
                  price_status: priceLabel(viewing.price_status),
                }} />
              </Dialog>
            )}
          </div>
        );
      }}
    </Resource>
  );
}
