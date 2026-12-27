"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { LogOut } from "lucide-react";
import { useSession } from "@/features/auth/session";
import { patch, post } from "@/services/api";
import type { Message, User } from "@/types/api";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Badge, StatusBadge } from "@/components/ui/feedback";
import { ErrorState, PageHeader } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";
import { CurrencyField, CurrencyOptions } from "@/features/projects/project-fields";
import { PASSWORD_HINT, passwordError } from "@/features/auth/password";
import { humanize } from "@/lib/utils";

export function SettingsPage() {
  const { user, setUser, logout } = useSession();
  const [profile, setProfile] = useState({
    full_name: user.full_name,
    organization_name: user.organization_name,
    default_currency: user.preferences?.default_currency || "USD",
  });
  const [passwords, setPasswords] = useState({ current: "", next: "", confirmation: "" });
  const saveProfile = useAction();
  const changePassword = useAction();
  const signOut = useAction();

  async function submitProfile(event: FormEvent) {
    event.preventDefault();
    if (!profile.full_name.trim() || !profile.organization_name.trim()) {
      saveProfile.setError(new Error("Full name and organization name are required."));
      return;
    }
    const result = await saveProfile.run(
      () => patch<User>("/auth/me", {
        full_name: profile.full_name.trim(),
        organization_name: profile.organization_name.trim(),
        default_currency: profile.default_currency,
      }),
      "Profile saved.",
    );
    if (result.ok) setUser(result.data);
  }

  async function submitPassword(event: FormEvent) {
    event.preventDefault();
    const invalid = passwordError(passwords.next, passwords.confirmation);
    if (invalid) {
      changePassword.setError(new Error(invalid));
      return;
    }
    const result = await changePassword.run(
      () => post<Message>("/auth/change-password", { current_password: passwords.current, new_password: passwords.next }),
      "Password changed. Other sessions have been signed out.",
    );
    if (result.ok) setPasswords({ current: "", next: "", confirmation: "" });
  }

  return (
    <>
      <PageHeader title="Settings" description="Manage your profile, organization, and account security." />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Panel title="Profile and preferences">
            <form onSubmit={submitProfile} className="space-y-4">
              <CurrencyOptions />
              <ErrorState error={saveProfile.error} />
              <Field label="Full name">
                <Input required maxLength={200} autoComplete="name" value={profile.full_name} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} />
              </Field>
              <Field label="Organization">
                <Input required maxLength={200} autoComplete="organization" value={profile.organization_name} onChange={(e) => setProfile({ ...profile, organization_name: e.target.value })} />
              </Field>
              <CurrencyField label="Default currency for new projects" value={profile.default_currency} onChange={(default_currency) => setProfile({ ...profile, default_currency })} />
              <div className="flex justify-end"><Button type="submit" loading={saveProfile.pending}>Save changes</Button></div>
            </form>
          </Panel>
          <Panel title="Change password" description="Changing your password signs out your other sessions.">
            <form onSubmit={submitPassword} className="space-y-4">
              <ErrorState error={changePassword.error} />
              <Field label="Current password">
                <Input type="password" required autoComplete="current-password" maxLength={128} value={passwords.current} onChange={(e) => setPasswords({ ...passwords, current: e.target.value })} />
              </Field>
              <Field label="New password" hint={PASSWORD_HINT}>
                <Input type="password" required autoComplete="new-password" minLength={10} maxLength={128} value={passwords.next} onChange={(e) => setPasswords({ ...passwords, next: e.target.value })} />
              </Field>
              <Field label="Confirm new password">
                <Input type="password" required autoComplete="new-password" minLength={10} maxLength={128} value={passwords.confirmation} onChange={(e) => setPasswords({ ...passwords, confirmation: e.target.value })} />
              </Field>
              <div className="flex justify-end"><Button type="submit" loading={changePassword.pending}>Change password</Button></div>
            </form>
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title="Account">
            <dl className="space-y-4 text-sm">
              <div><dt className="mb-1 text-xs text-slate-500">Email address</dt><dd className="break-all">{user.email}</dd></div>
              <div><dt className="mb-1 text-xs text-slate-500">Email verification</dt><dd>{user.email_verified ? <Badge tone="success">Verified</Badge> : <Badge tone="warning">Not verified</Badge>}</dd></div>
              <div><dt className="mb-1 text-xs text-slate-500">Role</dt><dd>{user.role === "admin" ? "Administrator" : user.role === "user" ? "Standard user" : humanize(user.role)}</dd></div>
              <div><dt className="mb-1 text-xs text-slate-500">Status</dt><dd><StatusBadge status={user.status} /></dd></div>
            </dl>
            <div className="mt-5 space-y-3 border-t border-slate-100 pt-5">
              <ErrorState error={signOut.error} />
              <Button variant="outline" className="w-full" loading={signOut.pending} onClick={() => void signOut.run(logout)}><LogOut /> Sign out</Button>
            </div>
          </Panel>
          <Panel title="Policies">
            <div className="flex flex-col gap-3 text-sm">
              <Link href="/terms" className="text-indigo-600 hover:underline">Terms of Service</Link>
              <Link href="/privacy" className="text-indigo-600 hover:underline">Privacy Policy</Link>
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
