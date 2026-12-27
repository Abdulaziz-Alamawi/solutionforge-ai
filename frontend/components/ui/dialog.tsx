"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
  side = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  side?: boolean;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          className={cn(
            "fixed z-50 flex flex-col bg-white shadow-2xl focus:outline-none",
            side
              ? "inset-y-0 left-0 w-80 max-w-[88vw]"
              : "top-1/2 left-1/2 max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-2xl",
            className,
          )}
          {...(!description ? { "aria-describedby": undefined } : {})}
        >
          <div className={cn("border-b border-slate-100 px-5 py-4 pr-12", side && "sr-only")}>
            <DialogPrimitive.Title className="text-lg font-semibold text-slate-900">{title}</DialogPrimitive.Title>
            {description && (
              <DialogPrimitive.Description className="mt-1 text-sm leading-relaxed text-slate-500">
                {description}
              </DialogPrimitive.Description>
            )}
          </div>
          <div className={cn("min-h-0 overflow-y-auto", side ? "flex flex-1 flex-col" : "p-5")}>{children}</div>
          <DialogPrimitive.Close
            className={cn(
              "absolute top-3.5 right-3.5 rounded-md p-1.5 text-slate-500 hover:bg-slate-100",
              side && "text-slate-300 hover:bg-slate-800",
            )}
            aria-label="Close"
          >
            <X className="size-4" />
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
