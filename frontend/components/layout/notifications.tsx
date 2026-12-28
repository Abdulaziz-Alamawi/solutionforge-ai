"use client";

import { useState } from "react";
import { Popover } from "radix-ui";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { post } from "@/services/api";
import type { Notification } from "@/types/api";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { ErrorState, Loading, Resource } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { cn, projectUrl, relativeTime } from "@/lib/utils";
import { aiErrorMessage } from "@/lib/ai-errors";

export function Notifications() {
  const [open, setOpen] = useState(false);
  const query = useApi<{ items: Notification[]; unread: number }>("/notifications", 60000);
  const action = useAction();
  const router = useRouter();
  const unread = query.data?.unread || 0;

  async function select(notification: Notification) {
    if (!notification.read) {
      const result = await action.run(() => post(`/notifications/${notification.id}/read`));
      if (!result.ok) return;
    }
    if (notification.project_id) {
      setOpen(false);
      router.push(projectUrl(notification.project_id));
    }
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}>
          <Bell />
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-semibold text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          collisionPadding={12}
          aria-label="Notifications"
          className="z-50 w-[calc(100vw-2rem)] max-w-sm overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h2 className="text-sm font-semibold">Notifications</h2>
            <Button
              variant="ghost"
              size="sm"
              disabled={!unread || action.pending}
              onClick={() => void action.run(() => post("/notifications/read-all"))}
            >
              <CheckCheck /> Mark all read
            </Button>
          </div>
          <div className="max-h-[65vh] overflow-y-auto">
            {action.error && <div className="p-3"><ErrorState error={action.error} /></div>}
            {query.loading && !query.data ? (
              <div className="p-3"><Loading rows={1} /></div>
            ) : (
              <Resource query={query}>
                {(data) =>
                  data.items.length ? (
                    <ul className="divide-y divide-slate-100">
                      {data.items.map((notification) => (
                        <li key={notification.id}>
                          <button
                            type="button"
                            onClick={() => void select(notification)}
                            className={cn("w-full px-4 py-3 text-left hover:bg-slate-50", !notification.read && "bg-indigo-50/50")}
                          >
                            <span className="flex items-center gap-2 text-sm font-medium text-slate-900">
                              {!notification.read && <span className="size-1.5 shrink-0 rounded-full bg-indigo-600" />}
                              {notification.title}
                            </span>
                            <span className="mt-1 block text-xs leading-relaxed text-slate-600">{aiErrorMessage(notification.message)}</span>
                            <span className="mt-1 block text-xs text-slate-400">{relativeTime(notification.created_at)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <EmptyState icon={Bell} title="You're all caught up" description="Workflow updates and review requests will appear here." compact />
                  )
                }
              </Resource>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
