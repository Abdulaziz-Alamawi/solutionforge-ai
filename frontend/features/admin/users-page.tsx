"use client";

import { useState } from "react";
import { Ban, Eye, Gauge, Search, UserCheck, Users } from "lucide-react";
import { useApi, useDebounced } from "@/hooks/use-api";
import { patch, queryString } from "@/services/api";
import type { AdminUser } from "@/types/admin";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/form";
import { Badge, EmptyState, StatusBadge } from "@/components/ui/feedback";
import { THead, Table, TBody, TD, TH, TR  } from "@/components/ui/table";
import { PageHeader, Pagination, Resource } from "@/components/shared/resource";
import { ConfirmButton } from "@/components/shared/actions";
import { useSession } from "@/features/auth/session";
import { TrialQuotas } from "@/features/workflows/launch-analysis";
import { TrialEditor } from "./trial-editor";
import { BulletList } from "@/components/shared/data-view";
import { formatDate } from "@/lib/utils";

function UserDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const query = useApi<AdminUser>(`/admin/users/${id}`);
  const [editing, setEditing] = useState(false);
  const { user: current } = useSession();

  if (editing && query.data) {
    return <TrialEditor userId={id} email={query.data.email} trial={query.data.trial} onClose={() => setEditing(false)} />;
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }} title={query.data?.full_name || "User details"} description={query.data?.email || "Account and trial information."} className="max-w-2xl">
      <Resource query={query}>
        {(user) => (
          <div className="space-y-5">
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div><dt className="mb-1 text-xs text-slate-500">Account status</dt><dd><StatusBadge status={user.status} /></dd></div>
              <div><dt className="mb-1 text-xs text-slate-500">Role</dt><dd>{user.role === "admin" ? "Administrator" : "Standard user"}</dd></div>
              <div><dt className="mb-1 text-xs text-slate-500">Email verified</dt><dd>{user.email_verified ? "Yes" : "No"}</dd></div>
              <div><dt className="mb-1 text-xs text-slate-500">Registered</dt><dd>{formatDate(user.created_at, true)}</dd></div>
              <div><dt className="mb-1 text-xs text-slate-500">Last sign-in</dt><dd>{formatDate(user.last_login_at, true)}</dd></div>
              <div><dt className="mb-1 text-xs text-slate-500">Organization ID</dt><dd className="break-all">{user.organization_id}</dd></div>
              <div><dt className="mb-1 text-xs text-slate-500">Trial status</dt><dd><StatusBadge status={user.trial.status} /></dd></div>
              <div><dt className="mb-1 text-xs text-slate-500">Trial expiration</dt><dd>{formatDate(user.trial.expires_at, true)}</dd></div>
            </dl>
            <div className="border-t border-slate-100 pt-5"><TrialQuotas trial={user.trial} /></div>
            {user.trial.restrictions.length > 0 && <BulletList items={user.trial.restrictions} />}
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
              <Button variant="outline" onClick={() => setEditing(true)}><Gauge /> Manage trial</Button>
              <UserStatusButton user={user} self={user.id === current.id} />
            </div>
          </div>
        )}
      </Resource>
    </Dialog>
  );
}

function UserStatusButton({ user, self }: { user: AdminUser; self: boolean }) {
  const suspend = user.status === "active";
  return (
    <ConfirmButton
      size="sm"
      variant={suspend ? "outline" : "secondary"}
      disabled={suspend && self}
      title={suspend ? "Suspend user?" : user.status === "pending" ? "Activate pending user?" : "Reactivate user?"}
      description={
        suspend
          ? `Suspend ${user.email}? The user will be signed out and their active workflows will be cancelled.`
          : user.status === "pending"
            ? `Activate ${user.email} without completing email verification? This starts the user's trial.`
            : `Restore access for ${user.email}?`
      }
      confirmLabel={suspend ? "Suspend user" : "Activate user"}
      destructive={suspend}
      onConfirm={() => patch(`/admin/users/${user.id}`, { status: suspend ? "suspended" : "active" })}
    >
      {suspend ? <Ban /> : <UserCheck />}
      {suspend ? "Suspend" : user.status === "pending" ? "Activate" : "Reactivate"}
    </ConfirmButton>
  );
}

export function AdminUsersPage() {
  const { user: current } = useSession();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const debounced = useDebounced(search);
  const limit = 25;
  const query = useApi<{ items: AdminUser[]; total: number }>(`/admin/users${queryString({ search: debounced, limit, offset })}`);

  return (
    <>
      <PageHeader eyebrow="Administration" title="Users" description="Review user accounts and suspend or reactivate access." />
      <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
        <div className="relative">
          <Search className="pointer-events-none absolute top-3 left-3 size-4 text-slate-400" />
          <Input aria-label="Search users by email" placeholder="Search by email address" maxLength={200} className="pl-9" value={search} onChange={(e) => { setSearch(e.target.value); setOffset(0); }} />
        </div>
        <Select aria-label="Filter current page by status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses on this page</option>
          <option value="active">Active</option>
          <option value="pending">Pending verification</option>
          <option value="suspended">Suspended</option>
        </Select>
      </div>
      <Resource query={query}>
        {(data) => {
          const filtered = data.items.filter((user) => !status || user.status === status);
          return (
            <Panel title={`Users (${data.total})`} contentClassName="p-0">
              {filtered.length ? (
                <Table>
                  <THead><TR><TH>User</TH><TH>Role</TH><TH>Account</TH><TH>Trial</TH><TH>Last sign-in</TH><TH>Actions</TH></TR></THead>
                  <TBody>
                    {filtered.map((user) => (
                      <TR key={user.id}>
                        <TD className="min-w-52">
                          <button type="button" onClick={() => setSelected(user.id)} className="text-left font-medium text-slate-900 hover:text-indigo-600">{user.full_name}</button>
                          <p className="mt-1 text-xs break-all text-slate-500">{user.email}</p>
                        </TD>
                        <TD><Badge tone={user.role === "admin" ? "info" : "neutral"}>{user.role === "admin" ? "Administrator" : "Standard user"}</Badge></TD>
                        <TD><StatusBadge status={user.status} /></TD>
                        <TD><StatusBadge status={user.trial.status} /></TD>
                        <TD className="whitespace-nowrap">{formatDate(user.last_login_at, true)}</TD>
                        <TD>
                          <div className="flex gap-2">
                            <Button size="sm" variant="ghost" onClick={() => setSelected(user.id)}><Eye /> Details</Button>
                            <UserStatusButton user={user} self={user.id === current.id} />
                          </div>
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              ) : <EmptyState icon={Users} title="No matching users" compact />}
              <Pagination offset={offset} limit={limit} total={data.total} count={data.items.length} onChange={setOffset} />
            </Panel>
          );
        }}
      </Resource>
      {selected && <UserDetail id={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
