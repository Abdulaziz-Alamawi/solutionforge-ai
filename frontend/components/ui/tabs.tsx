"use client";

import * as React from "react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

export function Tabs({
  value,
  onValueChange,
  items,
  label,
  children,
}: {
  value: string;
  onValueChange: (value: string) => void;
  items: { value: string; label: React.ReactNode }[];
  label: string;
  children: React.ReactNode;
}) {
  return (
    <TabsPrimitive.Root value={value} onValueChange={onValueChange}>
      <div className="mb-6 overflow-x-auto border-b border-slate-200">
        <TabsPrimitive.List aria-label={label} className="flex min-w-max gap-1">
          {items.map((item) => (
            <TabsPrimitive.Trigger
              key={item.value}
              value={item.value}
              className={cn(
                "-mb-px border-b-2 border-transparent px-3.5 py-3 text-sm font-medium whitespace-nowrap text-slate-500 transition-colors",
                "hover:text-slate-900 data-[state=active]:border-indigo-600 data-[state=active]:text-indigo-700",
              )}
            >
              {item.label}
            </TabsPrimitive.Trigger>
          ))}
        </TabsPrimitive.List>
      </div>
      <TabsPrimitive.Content value={value} className="focus-visible:outline-none">
        {children}
      </TabsPrimitive.Content>
    </TabsPrimitive.Root>
  );
}
