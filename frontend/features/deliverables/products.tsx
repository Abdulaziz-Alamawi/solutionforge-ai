"use client";

import { useState } from "react";
import { BookOpen, PackageSearch, Search } from "lucide-react";
import { useProject } from "@/features/projects/project-context";
import { refreshAll, useApi } from "@/hooks/use-api";
import { put } from "@/services/api";
import type { ProductsResponse, ResearchSource } from "@/types/deliverables";
import { Card, Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Alert, Badge, EmptyState, StatusBadge } from "@/components/ui/feedback";
import { THead, Table, TBody, TD, TH, TR  } from "@/components/ui/table";
import { ErrorState, Resource } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { BulletList, Disclosure, ExternalSource, TextBlock } from "@/components/shared/data-view";
import { formatDate, humanize } from "@/lib/utils";

function SourceDetails({ source }: { source: ResearchSource }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">
          {source.url ? <ExternalSource url={source.url}>{source.title}</ExternalSource> : source.title}
        </h3>
        <Badge tone={source.inspected ? "success" : "warning"}>{source.inspected ? "Inspected" : "Not inspected"}</Badge>
      </div>
      <dl className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
        <div><dt className="text-slate-400">Publisher</dt><dd className="mt-1 text-slate-700">{source.publisher || "Not recorded"}</dd></div>
        <div><dt className="text-slate-400">Source type</dt><dd className="mt-1 text-slate-700">{humanize(source.source_type)}</dd></div>
        <div><dt className="text-slate-400">Published</dt><dd className="mt-1 text-slate-700">{formatDate(source.published_at)}</dd></div>
        <div><dt className="text-slate-400">Accessed</dt><dd className="mt-1 text-slate-700">{formatDate(source.accessed_at)}</dd></div>
      </dl>
      {source.metadata_json?.location && <p className="text-xs break-all text-slate-500">Location: {source.metadata_json.location}</p>}
      {source.content && <Disclosure title="View extracted source content"><TextBlock>{source.content}</TextBlock></Disclosure>}
    </div>
  );
}

export function ProductsTab() {
  const { project, editable } = useProject();
  const query = useApi<ProductsResponse>(`/projects/${project.id}/products`);
  const [search, setSearch] = useState("");
  const [verification, setVerification] = useState("");
  const [compare, setCompare] = useState<string[]>([]);
  const action = useAction();

  async function toggleChoice(productId: string, selected: boolean) {
    const current = (query.data?.items || []).filter((item) => item.selected).map((item) => item.id);
    const product_ids = selected ? [...current, productId] : current.filter((id) => id !== productId);
    const result = await action.run(
      () => put(`/projects/${project.id}/products/selection`, { product_ids }),
      selected ? "Product chosen for this case." : "Product removed from this case.",
    );
    if (result.ok) refreshAll();
  }

  return (
    <Resource query={query}>
      {(data) => {
        const term = search.toLowerCase().trim();
        const filtered = data.items.filter((product) =>
          (!verification || product.verification_status === verification) &&
          (!term || `${product.product_name} ${product.vendor} ${product.data.category || ""}`.toLowerCase().includes(term)),
        );
        const compared = data.items.filter((product) => compare.includes(product.id));
        const specificationNames = Array.from(new Set(compared.flatMap((product) => (product.data.specifications || []).map((spec) => spec.name))));

        return (
          <div className="space-y-5">
            {data.limitations.length > 0 && (
              <Alert tone="warning" title="Research limitations"><BulletList items={data.limitations} /></Alert>
            )}
            <ErrorState error={action.error} />
            {data.items.some((item) => item.selected) && (
              <Alert title="Chosen products">
                Bill of Materials will use the chosen products, quantities, and prices.
              </Alert>
            )}
            {data.items.length === 0 ? (
              <Card>
                <EmptyState icon={PackageSearch} title="No product recommendations" description="Continue the analyzed RFP case to research products for this solution." />
              </Card>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-3 left-3 size-4 text-slate-400" />
                    <Input aria-label="Search products" placeholder="Search products, vendors, or categories" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
                  </div>
                  <Select aria-label="Filter by verification status" value={verification} onChange={(e) => setVerification(e.target.value)}>
                    <option value="">All verification statuses</option>
                    <option value="supported">Supported by sources</option>
                    <option value="unverified">Unverified</option>
                  </Select>
                </div>

                <div className="grid gap-5 xl:grid-cols-2">
                  {filtered.map((product) => {
                    const selected = compare.includes(product.id);
                    return (
                      <Panel
                        key={product.id}
                        title={product.product_name}
                        description={[product.vendor, product.data.category].filter(Boolean).join(" · ")}
                        action={<StatusBadge status={product.verification_status} label={product.verification_status === "supported" ? "Supported by sources" : undefined} />}
                      >
                        <div className="space-y-4">
                          {product.verification_status !== "supported" && (
                            <Alert tone="warning">This recommendation is unverified. Confirm its details with official documentation.</Alert>
                          )}
                          <dl className="grid gap-3 text-sm sm:grid-cols-2">
                            <div><dt className="text-xs font-semibold text-slate-500 uppercase">Vendor</dt><dd className="mt-1">{product.vendor || "Not recorded"}</dd></div>
                            <div><dt className="text-xs font-semibold text-slate-500 uppercase">Product name</dt><dd className="mt-1">{product.product_name}</dd></div>
                            <div><dt className="text-xs font-semibold text-slate-500 uppercase">Model</dt><dd className="mt-1">{product.data.specifications?.find((spec) => /model/i.test(spec.name))?.value || product.product_name}</dd></div>
                            <div><dt className="text-xs font-semibold text-slate-500 uppercase">Part number or SKU</dt><dd className="mt-1">{product.data.specifications?.find((spec) => /sku|part/i.test(spec.name))?.value || "Not recorded"}</dd></div>
                            <div><dt className="text-xs font-semibold text-slate-500 uppercase">Alternatives</dt><dd className="mt-1">{product.data.reason || "Not recorded"}</dd></div>
                            <div><dt className="text-xs font-semibold text-slate-500 uppercase">Price</dt><dd className="mt-1">{product.verification_status === "supported" ? "Official source when a price is recorded" : "Estimate, not an official quote"}</dd></div>
                          </dl>
                          <div>
                            <h3 className="mb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">Recommendation</h3>
                            <TextBlock>{product.data.reason || "No reason recorded."}</TextBlock>
                          </div>
                          <div>
                            <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">Technical specifications</h3>
                            {product.data.specifications?.length ? (
                              <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                                {product.data.specifications.map((spec, index) => (
                                  <div key={index} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] gap-3 px-3 py-2 text-sm">
                                    <dt className="text-slate-500">{spec.name}</dt><dd className="break-words text-slate-800">{spec.value}</dd>
                                  </div>
                                ))}
                              </dl>
                            ) : <p className="text-sm text-slate-500">No specifications recorded.</p>}
                          </div>
                          <dl className="grid gap-4 sm:grid-cols-2">
                            <div><dt className="mb-1 text-xs font-semibold text-slate-500 uppercase">Compatibility</dt><dd><TextBlock>{product.data.compatibility || "Not recorded"}</TextBlock></dd></div>
                            <div><dt className="mb-1 text-xs font-semibold text-slate-500 uppercase">Lifecycle</dt><dd><TextBlock>{product.data.lifecycle || "Not recorded"}</TextBlock></dd></div>
                          </dl>
                          <div>
                            <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">Supporting sources</h3>
                            {product.data.source_ids?.length ? (
                              <ul className="space-y-2 text-sm">
                                {product.data.source_ids.map((id) => {
                                  const source = data.sources.find((item) => item.metadata_json?.reference === id || item.id === id);
                                  return (
                                    <li key={id}>
                                      {source ? (
                                        <>
                                          {source.url ? <ExternalSource url={source.url}>{source.title}</ExternalSource> : source.title}
                                          <span className="ml-2 text-xs text-slate-500">
                                            {source.accessed_at ? `Accessed ${formatDate(source.accessed_at)}` : "Access date not recorded"}
                                          </span>
                                        </>
                                      ) : <span className="text-slate-500">Referenced source is unavailable.</span>}
                                    </li>
                                  );
                                })}
                              </ul>
                            ) : <p className="text-sm text-amber-700">No supporting sources recorded.</p>}
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                            <Button
                              size="sm"
                              variant={product.selected ? "outline" : "default"}
                              disabled={!editable || action.pending}
                              onClick={() => void toggleChoice(product.id, !product.selected)}
                            >
                              {product.selected ? "Chosen for this case" : "Choose this option"}
                            </Button>
                          </div>
                          <label className="flex items-center gap-2 text-sm text-slate-700">
                            <input
                              type="checkbox"
                              className="accent-indigo-600"
                              checked={selected}
                              disabled={!selected && compare.length >= 4}
                              onChange={(e) => setCompare((current) => e.target.checked ? [...current, product.id] : current.filter((id) => id !== product.id))}
                            />
                            Include in comparison
                          </label>
                        </div>
                      </Panel>
                    );
                  })}
                </div>
                {!filtered.length && <Card><EmptyState icon={Search} title="No matching products" compact /></Card>}

                {compared.length >= 2 && (
                  <Panel title="Product comparison" description="Compare up to four selected products." contentClassName="p-0">
                    <Table>
                      <THead>
                        <TR><TH>Attribute</TH>{compared.map((product) => <TH key={product.id}>{product.product_name}</TH>)}</TR>
                      </THead>
                      <TBody>
                        <TR><TD className="font-medium">Vendor</TD>{compared.map((p) => <TD key={p.id}>{p.vendor}</TD>)}</TR>
                        <TR><TD className="font-medium">Verification</TD>{compared.map((p) => <TD key={p.id}><StatusBadge status={p.verification_status} /></TD>)}</TR>
                        {specificationNames.map((name) => (
                          <TR key={name}>
                            <TD className="font-medium">{name}</TD>
                            {compared.map((p) => <TD key={p.id}>{p.data.specifications?.find((spec) => spec.name === name)?.value || "Not recorded"}</TD>)}
                          </TR>
                        ))}
                        <TR><TD className="font-medium">Compatibility</TD>{compared.map((p) => <TD key={p.id}>{p.data.compatibility || "Not recorded"}</TD>)}</TR>
                        <TR><TD className="font-medium">Lifecycle</TD>{compared.map((p) => <TD key={p.id}>{p.data.lifecycle || "Not recorded"}</TD>)}</TR>
                      </TBody>
                    </Table>
                  </Panel>
                )}
              </>
            )}

            <Panel title={`Research sources (${data.sources.length})`}>
              {data.sources.length ? (
                <div className="divide-y divide-slate-100">
                  {data.sources.map((source) => <div key={source.id} className="py-4 first:pt-0 last:pb-0"><SourceDetails source={source} /></div>)}
                </div>
              ) : <EmptyState icon={BookOpen} title="No research sources" compact />}
            </Panel>
          </div>
        );
      }}
    </Resource>
  );
}
