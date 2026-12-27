"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthFrame } from "./auth-frame";
import { PASSWORD_HINT, passwordError, safeNext } from "./password";
import { useApi } from "@/hooks/use-api";
import { ApiError, post } from "@/services/api";
import type { AuthConfig, AuthResponse } from "@/types/api";
import { Checkbox, Field, Input } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { ErrorState, Loading } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";

function subscribeLocation(callback: () => void) {
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}

export function LoginForm() {
  const router = useRouter();
  const config = useApi<AuthConfig>("/auth/config");
  const action = useAction();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const expired = useSyncExternalStore(
    subscribeLocation,
    () => new URLSearchParams(window.location.search).get("expired") === "1",
    () => false,
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    const result = await action.run(() => post<AuthResponse>("/auth/login", { email: email.trim(), password }));
    if (result.ok) {
      router.replace(safeNext(new URLSearchParams(window.location.search).get("next")));
      router.refresh();
    }
  }

  const needsVerification = action.error instanceof ApiError && action.error.code === "verification_required";

  return (
    <AuthFrame title="Welcome back" description="Sign in to your private SolutionForge AI workspace." showCopyright>
      <div className="space-y-5">
        {expired && <Alert tone="warning">Your session has ended. Sign in again to continue.</Alert>}
        {config.data?.setup_required && (
          <Alert title="Initial administrator setup is required">
            <Link href="/setup" className="font-medium underline">Create the initial administrator account</Link>
          </Alert>
        )}
        {config.error && <ErrorState error={config.error} retry={config.reload} />}
        <form onSubmit={submit} className="space-y-4">
          <ErrorState error={action.error} />
          {needsVerification && (
            <Alert>
              <Link href="/verify-email" className="font-medium underline">Verify your email or request a new link</Link>
            </Alert>
          )}
          <Field label="Email address">
            <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Password">
            <Input type="password" autoComplete="current-password" required maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <div className="text-right">
            <Link href="/forgot-password" className="text-sm font-medium text-indigo-600 hover:underline">Forgot password?</Link>
          </div>
          <Button type="submit" className="w-full" loading={action.pending}>Sign in</Button>
        </form>
        {config.data?.registration_enabled ? (
          <p className="text-center text-sm text-slate-500">
            New to SolutionForge AI? <Link href="/register" className="font-medium text-indigo-600 hover:underline">Create an account</Link>
          </p>
        ) : config.data && !config.data.setup_required ? (
          <p className="text-center text-sm text-slate-500">New registrations are currently disabled.</p>
        ) : null}
      </div>
    </AuthFrame>
  );
}

export function RegisterForm({ setup = false }: { setup?: boolean }) {
  const router = useRouter();
  const config = useApi<AuthConfig>("/auth/config");
  const action = useAction();
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    organization_name: "",
    password: "",
    confirmation: "",
    setup_token: "",
  });
  const [accepted, setAccepted] = useState(false);
  const [done, setDone] = useState("");
  const update = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const invalid = passwordError(form.password, form.confirmation);
    if (invalid) {
      action.setError(new Error(invalid));
      return;
    }
    if (!form.full_name.trim()) {
      action.setError(new Error("Full name is required."));
      return;
    }
    const body = {
      email: form.email.trim(),
      password: form.password,
      full_name: form.full_name.trim(),
      organization_name: form.organization_name.trim(),
    };
    const result = await action.run(() =>
      setup
        ? post<AuthResponse>("/auth/setup", { ...body, setup_token: form.setup_token.trim() })
        : post<AuthResponse>("/auth/register", body),
    );
    if (result.ok) {
      if (result.data.user) {
        router.replace("/dashboard");
        router.refresh();
      } else {
        setDone(result.data.message);
      }
    }
  }

  const title = setup ? "Set up your platform" : "Create your account";
  const description = setup
    ? "Create the initial administrator account for this SolutionForge AI installation."
    : "Start your free trial and create a private workspace for your technology projects.";

  if (done) {
    return (
      <AuthFrame title="Check your email" description={done}>
        <div className="space-y-4">
          <Alert tone="success">Open the verification link sent to {form.email} to activate your account.</Alert>
          <Button asChild className="w-full"><Link href="/login">Go to sign in</Link></Button>
          <p className="text-center text-sm"><Link className="text-indigo-600 hover:underline" href="/verify-email">Resend verification email</Link></p>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title={title} description={description}>
      {config.loading ? (
        <Loading rows={2} />
      ) : config.error ? (
        <ErrorState error={config.error} retry={config.reload} />
      ) : setup && !config.data?.setup_required ? (
        <div className="space-y-4">
          <Alert>The initial administrator has already been created.</Alert>
          <Button asChild className="w-full"><Link href="/login">Sign in</Link></Button>
        </div>
      ) : !setup && !config.data?.registration_enabled ? (
        <div className="space-y-4">
          <Alert tone="warning">New registrations are currently disabled. Contact the platform administrator.</Alert>
          {config.data?.setup_required && <Button asChild className="w-full"><Link href="/setup">Set up administrator</Link></Button>}
          <Button asChild variant="outline" className="w-full"><Link href="/login">Back to sign in</Link></Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <ErrorState error={action.error} />
          {setup && (
            <>
              <Alert title="Find your setup token">
                Open <code className="rounded bg-white/70 px-1 py-0.5 text-xs break-all">%LOCALAPPDATA%\SolutionForgeAI\setup-token</code> on
                the computer running the server. On a hosted server, the token may be stored in the backend&apos;s{" "}
                <code>INITIAL_SETUP_TOKEN</code> environment variable. Paste the token below.
              </Alert>
              <Field label="Setup token">
                <Input type="password" autoComplete="off" required maxLength={200} value={form.setup_token} onChange={(e) => update("setup_token", e.target.value)} />
              </Field>
            </>
          )}
          {!setup && config.data?.setup_required && (
            <Alert>
              This platform has no administrator yet. <Link href="/setup" className="font-medium underline">Complete initial setup</Link>
            </Alert>
          )}
          {!setup && config.data?.require_email_verification && !config.data.email_delivery_configured && (
            <Alert tone="warning">Email verification is required, but email delivery is not configured. Contact the administrator.</Alert>
          )}
          <Field label="Full name">
            <Input autoComplete="name" required maxLength={200} value={form.full_name} onChange={(e) => update("full_name", e.target.value)} />
          </Field>
          <Field label="Work email">
            <Input type="email" autoComplete="email" required value={form.email} onChange={(e) => update("email", e.target.value)} />
          </Field>
          <Field label="Organization (optional)">
            <Input autoComplete="organization" maxLength={200} value={form.organization_name} onChange={(e) => update("organization_name", e.target.value)} />
          </Field>
          <Field label="Password" hint={PASSWORD_HINT}>
            <Input type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={form.password} onChange={(e) => update("password", e.target.value)} />
          </Field>
          <Field label="Confirm password">
            <Input type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={form.confirmation} onChange={(e) => update("confirmation", e.target.value)} />
          </Field>
          <Checkbox
            checked={accepted}
            onCheckedChange={setAccepted}
            label={
              <>
                I agree to the <Link href="/terms" target="_blank" className="text-indigo-600 underline">Terms of Service</Link> and{" "}
                <Link href="/privacy" target="_blank" className="text-indigo-600 underline">Privacy Policy</Link>.
              </>
            }
          />
          <Button type="submit" className="w-full" loading={action.pending} disabled={!accepted}>
            {setup ? "Create administrator" : "Create account"}
          </Button>
          <p className="text-center text-sm text-slate-500">
            Already have an account? <Link href="/login" className="font-medium text-indigo-600 hover:underline">Sign in</Link>
          </p>
        </form>
      )}
    </AuthFrame>
  );
}
