"use client";

import { useState } from "react";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import type { Domain, ProjectFields } from "@/types/api";
import { lines } from "@/lib/utils";

export const PROJECT_CURRENCIES = [
  { value: "SAR", label: "Saudi riyal (SAR)" },
  { value: "USD", label: "US dollar (USD)" },
  { value: "SAR,USD", label: "Saudi riyal and US dollar" },
];

export function currencyLabel(value: string) {
  return PROJECT_CURRENCIES.find((currency) => currency.value === value)?.label || value;
}

export function lineCurrencies(projectCurrency: string) {
  if (projectCurrency === "SAR,USD") return ["SAR", "USD"];
  return projectCurrency === "USD" ? ["USD"] : ["SAR"];
}

export function CurrencyField({ value, onChange, label = "Currency" }: { value: string; onChange: (value: string) => void; label?: string }) {
  const selected = PROJECT_CURRENCIES.some((currency) => currency.value === value) ? value : "SAR";
  return (
    <Field label={label} hint="A project can use SAR, USD, or both. Prices stay in the currency they were entered in.">
      <Select required value={selected} onChange={(event) => onChange(event.target.value)} aria-label={label}>
        {PROJECT_CURRENCIES.map((currency) => <option key={currency.value} value={currency.value}>{currency.label}</option>)}
      </Select>
    </Field>
  );
}

export function BasicProjectFields({
  value,
  onChange,
}: {
  value: ProjectFields;
  onChange: (changes: Partial<ProjectFields>) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Project name" className="sm:col-span-2">
        <Input required maxLength={200} value={value.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="Enter a descriptive project name" />
      </Field>
      <Field label="Customer">
        <Input maxLength={200} value={value.customer_name} onChange={(e) => onChange({ customer_name: e.target.value })} placeholder="Customer organization" />
      </Field>
      <CurrencyField value={value.currency} onChange={(currency) => onChange({ currency })} />
      <Field label="Description" className="sm:col-span-2">
        <Textarea maxLength={10000} rows={4} value={value.description} onChange={(e) => onChange({ description: e.target.value })} placeholder="Describe the customer's situation and the solution they need." />
      </Field>
    </div>
  );
}

export function ListTextField({
  label,
  value,
  onChange,
  hint = "Enter one item per line.",
  rows = 4,
}: {
  label: string;
  value: string[];
  onChange: (value: string[]) => void;
  hint?: string;
  rows?: number;
}) {
  const [text, setText] = useState(value.join("\n"));
  const [previous, setPrevious] = useState(value);

  // Preserve trailing newlines while typing, and synchronize external replacements.
  if (previous !== value) {
    setPrevious(value);
    if (lines(text).join("\n") !== value.join("\n")) setText(value.join("\n"));
  }

  return (
    <Field label={label} hint={hint}>
      <Textarea
        rows={rows}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          const next = lines(event.target.value);
          setPrevious(next);
          onChange(next);
        }}
      />
    </Field>
  );
}

export function DomainSelect({ domains, value, onChange, allowAll = false }: { domains: Domain[]; value: string; onChange: (value: string) => void; allowAll?: boolean }) {
  return (
    <Select value={value} onChange={(event) => onChange(event.target.value)} required={!allowAll} aria-label="Technology domain">
      <option value="">{allowAll ? "All domains" : "Select a domain"}</option>
      {domains.map((domain) => <option key={domain.key} value={domain.key}>{domain.name}</option>)}
    </Select>
  );
}

export function projectFields(project: ProjectFields): ProjectFields {
  return {
    name: project.name,
    customer_name: project.customer_name,
    description: project.description,
    domain: project.domain,
    additional_domains: project.additional_domains,
    objectives: project.objectives,
    requirements_text: project.requirements_text,
    constraints: project.constraints,
    currency: project.currency,
  };
}

export function validateProject(fields: ProjectFields): string | null {
  if (!fields.name.trim()) return "Enter a project name.";
  if (!fields.domain) return "Select a technology domain.";
  if (!["SAR", "USD", "SAR,USD"].includes(fields.currency)) return "Choose SAR, USD, or both.";
  for (const [name, values] of [["objectives", fields.objectives], ["constraints", fields.constraints]] as const) {
    if (values.length > 30) return `Enter no more than 30 ${name}.`;
    if (values.some((value) => value.length > 2000)) return `Each entry in ${name} must contain at most 2,000 characters.`;
  }
  return null;
}
