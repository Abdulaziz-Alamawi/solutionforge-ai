"use client";

import { useState, type FormEvent } from "react";
import type { BOMInput, BOMItem, BOMResponse, PriceStatus } from "@/types/deliverables";
import { put } from "@/services/api";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { Alert } from "@/components/ui/feedback";
import { ErrorState } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { currencyLabel, lineCurrencies } from "@/features/projects/project-fields";

export function bomInput(item: BOMInput): BOMInput {
  return {
    category: item.category,
    vendor: item.vendor,
    product: item.product,
    sku: item.sku || "",
    description: item.description,
    technical_specifications: item.technical_specifications,
    quantity: item.quantity,
    unit: item.unit,
    unit_price: item.unit_price,
    currency: item.currency,
    price_source: item.price_source,
    price_status: item.price_status,
    cost_type: item.cost_type,
    expense_type: item.expense_type,
    recurrence: item.recurrence,
    is_implementation: item.is_implementation,
    optional: item.optional,
    assumptions: item.assumptions,
    notes: item.notes,
  };
}

export function BOMEditor({
  projectId,
  currency,
  bom,
  index,
  onClose,
}: {
  projectId: string;
  currency: string;
  bom: BOMResponse;
  index: number | null;
  onClose: () => void;
}) {
  const original: BOMItem | null = index === null ? null : bom.items[index];
  const choices = lineCurrencies(currency);
  const [item, setItem] = useState<BOMInput>(() => original ? bomInput(original) : {
    category: "",
    vendor: "",
    product: "",
    sku: "",
    description: "",
    technical_specifications: "",
    quantity: 1,
    unit: "unit",
    unit_price: null,
    currency: choices[0],
    price_source: "",
    price_status: "unavailable",
    cost_type: "one_time",
    expense_type: "CAPEX",
    recurrence: "none",
    is_implementation: false,
    optional: false,
    assumptions: "",
    notes: "",
  });
  const action = useAction();

  function change(changes: Partial<BOMInput>) {
    setItem((current) => {
      const next = { ...current, ...changes };
      const priceChanged = ["unit_price", "currency", "price_source", "vendor", "product"].some((key) => key in changes);
      if (priceChanged && current.price_status === "verified" && !("price_status" in changes)) {
        next.price_status = "user_provided";
      }
      return next;
    });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!item.product.trim() && !item.description.trim()) {
      action.setError(new Error("Enter a product name or description."));
      return;
    }
    if ((item.quantity !== null && (!Number.isFinite(item.quantity) || item.quantity < 0)) ||
        (item.unit_price !== null && (!Number.isFinite(item.unit_price) || item.unit_price < 0))) {
      action.setError(new Error("Quantity and unit price must be zero or positive numbers."));
      return;
    }
    const next = { ...item };
    if (next.unit_price === null) next.price_status = "unavailable";
    else if (next.price_status === "unavailable") {
      action.setError(new Error("Select a price status for the entered price."));
      return;
    }
    const items = bom.items.map(bomInput);
    if (index === null) items.push(next);
    else items[index] = next;
    const result = await action.run(() => put(`/projects/${projectId}/bom`, { items }), "Bill of materials saved.");
    if (result.ok) onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !action.pending) onClose(); }} title={original ? `Edit item ${original.item_number}` : "Add BOM item"} description="The server calculates extended prices and totals when you save." className="max-w-3xl">
      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Product"><Input maxLength={300} value={item.product} onChange={(e) => change({ product: e.target.value })} /></Field>
          <Field label="SKU"><Input maxLength={120} value={item.sku} onChange={(e) => change({ sku: e.target.value })} placeholder="Part number or SKU" /></Field>
          <Field label="Vendor"><Input maxLength={300} value={item.vendor} onChange={(e) => change({ vendor: e.target.value })} /></Field>
          <Field label="Category"><Input maxLength={100} value={item.category} onChange={(e) => change({ category: e.target.value })} /></Field>
          <Field label="Unit"><Input maxLength={40} value={item.unit} onChange={(e) => change({ unit: e.target.value })} /></Field>
          <Field label="Description" className="sm:col-span-2"><Textarea rows={2} maxLength={5000} value={item.description} onChange={(e) => change({ description: e.target.value })} /></Field>
          <Field label="Technical specifications" className="sm:col-span-2"><Textarea rows={2} maxLength={5000} value={item.technical_specifications} onChange={(e) => change({ technical_specifications: e.target.value })} /></Field>
          <Field label="Quantity" hint="Leave blank if the quantity is unknown.">
            <Input type="number" min={0} max={100000000} step="any" value={item.quantity ?? ""} onChange={(e) => change({ quantity: e.target.value === "" ? null : Number(e.target.value) })} />
          </Field>
          <Field label="Unit price" hint="Leave blank if a quotation is required.">
            <Input
              type="number"
              min={0}
              max={100000000000}
              step="any"
              value={item.unit_price ?? ""}
              onChange={(e) => {
                const value = e.target.value === "" ? null : Number(e.target.value);
                change({
                  unit_price: value,
                  ...(value === null ? { price_status: "unavailable" as const } : item.price_status === "unavailable" ? { price_status: "user_provided" as const } : {}),
                });
              }}
            />
          </Field>
          <Field label="Currency" hint="Use a currency this project accepts. SAR and USD are totaled separately.">
            <Select value={choices.includes(item.currency) ? item.currency : choices[0]} onChange={(event) => change({ currency: event.target.value })}>
              {choices.map((code) => <option key={code} value={code}>{code}</option>)}
            </Select>
          </Field>
          <Field label="Price status">
            <Select value={item.price_status} onChange={(e) => change({ price_status: e.target.value as PriceStatus })}>
              {original?.price_status === "verified" && <option value="verified">Verified price</option>}
              <option value="user_provided">User-provided price</option>
              <option value="indicative">Indicative estimate</option>
              <option value="assumed">Assumed price</option>
              <option value="unavailable">Price unavailable</option>
            </Select>
          </Field>
          <Field label="Price source" className="sm:col-span-2">
            <Input maxLength={2000} value={item.price_source} onChange={(e) => change({ price_source: e.target.value })} placeholder="Quotation reference, document, or source URL" />
          </Field>
          <Field label="Cost type">
            <Select
              value={item.cost_type}
              onChange={(e) => {
                const cost_type = e.target.value as BOMInput["cost_type"];
                change({ cost_type, recurrence: cost_type === "recurring" ? "annual" : "none" });
              }}
            >
              <option value="one_time">One-time</option>
              <option value="recurring">Recurring</option>
            </Select>
          </Field>
          <Field label="Recurrence">
            <Select value={item.recurrence} disabled={item.cost_type === "one_time"} onChange={(e) => change({ recurrence: e.target.value as BOMInput["recurrence"] })}>
              <option value="none">None</option>
              <option value="monthly">Monthly</option>
              <option value="annual">Annual</option>
            </Select>
          </Field>
          <Field label="Expense type">
            <Select value={item.expense_type} onChange={(e) => change({ expense_type: e.target.value as BOMInput["expense_type"] })}>
              <option value="CAPEX">CAPEX</option>
              <option value="OPEX">OPEX</option>
            </Select>
          </Field>
          <div className="flex flex-col justify-center gap-3 pt-2">
            <Checkbox label="Implementation cost" checked={item.is_implementation} onCheckedChange={(is_implementation) => change({ is_implementation })} />
            <Checkbox label="Optional component" checked={item.optional} onCheckedChange={(optional) => change({ optional })} />
          </div>
          <Field label="Assumptions" className="sm:col-span-2"><Textarea rows={2} maxLength={5000} value={item.assumptions} onChange={(e) => change({ assumptions: e.target.value })} /></Field>
          <Field label="Notes" className="sm:col-span-2"><Textarea rows={2} maxLength={5000} value={item.notes} onChange={(e) => change({ notes: e.target.value })} /></Field>
        </div>
        {!choices.includes(item.currency) && <Alert tone="warning">This currency is not accepted for the project ({currencyLabel(currency)}). The item will be excluded from totals.</Alert>}
        <Alert tone="warning">Saving changes marks existing deliverables as requiring a new review.</Alert>
        <ErrorState error={action.error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={action.pending} onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={action.pending}>Save item</Button>
        </div>
      </form>
    </Dialog>
  );
}
