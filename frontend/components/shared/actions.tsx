"use client";

import * as React from "react";
import { CheckCircle2, X } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ErrorState } from "./resource";
import { download } from "@/services/api";

const ToastContext = React.createContext<(message: string) => void>(() => {});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<{ id: number; message: string }[]>([]);
  const counter = React.useRef(0);
  const notify = React.useCallback((message: string) => {
    const id = ++counter.current;
    setToasts((current) => [...current.slice(-3), { id, message }]);
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 4500);
  }, []);
  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-[100] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2">
        {toasts.map((toast) => (
          <div key={toast.id} className="pointer-events-auto flex items-start gap-3 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white shadow-xl">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-400" aria-hidden="true" />
            <p className="flex-1">{toast.message}</p>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToasts((current) => current.filter((item) => item.id !== toast.id))}
            >
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => React.useContext(ToastContext);

export function useAction() {
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<Error | null>(null);
  const locked = React.useRef(false);
  const notify = useToast();

  const run = React.useCallback(
    async <T,>(operation: () => Promise<T>, success?: string): Promise<{ ok: true; data: T } | { ok: false }> => {
      if (locked.current) return { ok: false };
      locked.current = true;
      setPending(true);
      setError(null);
      try {
        const data = await operation();
        if (success) notify(success);
        return { ok: true, data };
      } catch (caught) {
        setError(caught instanceof Error ? caught : new Error("An unexpected error occurred."));
        return { ok: false };
      } finally {
        locked.current = false;
        setPending(false);
      }
    },
    [notify],
  );

  return { run, pending, error, setError };
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  destructive = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: React.ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => Promise<unknown>;
}) {
  const action = useAction();
  const { setError } = action;
  React.useEffect(() => {
    if (open) setError(null);
  }, [open, setError]);

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!action.pending) onOpenChange(value);
      }}
      title={title}
      description={description}
    >
      <div className="space-y-4">
        <ErrorState error={action.error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={action.pending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            loading={action.pending}
            onClick={async () => {
              const result = await action.run(onConfirm);
              if (result.ok) onOpenChange(false);
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export function ConfirmButton({
  children,
  title,
  description,
  confirmLabel,
  destructive,
  onConfirm,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "onClick" | "title"> & {
  title: string;
  description: React.ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => Promise<unknown>;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button {...props} onClick={() => setOpen(true)}>
        {children}
      </Button>
      {open && (
        <ConfirmDialog
          open={open}
          onOpenChange={setOpen}
          title={title}
          description={description}
          confirmLabel={confirmLabel}
          destructive={destructive}
          onConfirm={onConfirm}
        />
      )}
    </>
  );
}

export function DownloadButton({
  path,
  filename,
  children,
  variant = "outline",
  size = "sm",
  disabled,
  ariaLabel,
}: {
  path: string;
  filename: string;
  children: React.ReactNode;
  variant?: "outline" | "ghost" | "default" | "secondary";
  size?: "sm" | "default" | "icon";
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const action = useAction();
  return (
    <span className="inline-flex flex-col gap-1">
      <Button
        variant={variant}
        size={size}
        disabled={disabled}
        loading={action.pending}
        aria-label={ariaLabel}
        onClick={() => void action.run(() => download(path, filename))}
      >
        {children}
      </Button>
      {action.error && (
        <span role="alert" className="max-w-64 text-xs whitespace-normal text-red-600">
          {action.error.message}
        </span>
      )}
    </span>
  );
}
