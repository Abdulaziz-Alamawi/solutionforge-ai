"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { AuthFrame } from "./auth-frame";
import { PASSWORD_HINT, passwordError } from "./password";
import { post } from "@/services/api";
import type { AuthConfig, Message } from "@/types/api";
import { useApi } from "@/hooks/use-api";
import { Field, Input } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { ErrorState } from "@/components/shared/resource";
import { useAction } from "@/components/shared/actions";

function useFragmentToken() {
  const [token, setToken] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const read = () => {
      const hash = window.location.hash.replace(/^#/, "");
      if (hash) {
        const value = new URLSearchParams(hash).get("token") || "";
        setToken(value);
        window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      }
      setReady(true);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  return { token, ready };
}

function EmailRequestForm({ verification = false }: { verification?: boolean }) {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const action = useAction();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const result = await action.run(() =>
      post<Message>(verification ? "/auth/resend-verification" : "/auth/forgot-password", { email: email.trim() }),
    );
    if (result.ok) setMessage(result.data.message);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <ErrorState error={action.error} />
      {message && <Alert tone="success">{message}</Alert>}
      <Field label="Email address">
        <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Button type="submit" className="w-full" loading={action.pending} variant={verification ? "outline" : "default"}>
        {verification ? "Resend verification email" : "Send reset link"}
      </Button>
    </form>
  );
}

function BackToLogin() {
  return (
    <p className="mt-6 text-center text-sm">
      <Link href="/login" className="font-medium text-indigo-600 hover:underline">Back to sign in</Link>
    </p>
  );
}

export function ForgotPasswordForm() {
  const config = useApi<AuthConfig>("/auth/config");
  return (
    <AuthFrame title="Reset your password" description="Enter your account email to request a password reset link.">
      <div className="space-y-4">
        {config.data && !config.data.email_delivery_configured && (
          <Alert tone="warning">Email delivery is not configured on this platform. Contact the administrator for assistance.</Alert>
        )}
        <ErrorState error={config.error} retry={config.reload} />
        <EmailRequestForm />
      </div>
      <BackToLogin />
    </AuthFrame>
  );
}

export function ResetPasswordForm() {
  const { token, ready } = useFragmentToken();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [done, setDone] = useState("");
  const action = useAction();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const invalid = passwordError(password, confirmation);
    if (invalid) {
      action.setError(new Error(invalid));
      return;
    }
    const result = await action.run(() => post<Message>("/auth/reset-password", { token, password }));
    if (result.ok) {
      setDone(result.data.message);
      setPassword("");
      setConfirmation("");
    }
  }

  return (
    <AuthFrame title="Choose a new password" description="Your new password will replace the previous one and sign out existing sessions.">
      {done ? (
        <Alert tone="success">{done}</Alert>
      ) : ready && !token ? (
        <div className="space-y-4">
          <Alert tone="danger">This password reset link is missing its token. Open the complete link from your email or request a new one.</Alert>
          <Button asChild className="w-full"><Link href="/forgot-password">Request a new reset link</Link></Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <ErrorState error={action.error} />
          <Field label="New password" hint={PASSWORD_HINT}>
            <Input type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Field label="Confirm new password">
            <Input type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
          </Field>
          <Button type="submit" className="w-full" loading={action.pending} disabled={!ready || !token}>Reset password</Button>
          {action.error && <Link href="/forgot-password" className="block text-center text-sm text-indigo-600 hover:underline">Request a new reset link</Link>}
        </form>
      )}
      <BackToLogin />
    </AuthFrame>
  );
}

export function VerifyEmailForm() {
  const { token, ready } = useFragmentToken();
  const [done, setDone] = useState("");
  const action = useAction();

  async function verify() {
    const result = await action.run(() => post<Message>("/auth/verify-email", { token }));
    if (result.ok) setDone(result.data.message);
  }

  return (
    <AuthFrame title="Verify your email" description="Confirm your email address to activate your account.">
      {done ? (
        <div className="space-y-4">
          <Alert tone="success">{done}</Alert>
          <Button asChild className="w-full"><Link href="/login">Sign in</Link></Button>
        </div>
      ) : (
        <div className="space-y-5">
          <ErrorState error={action.error} />
          {token ? (
            <Button className="w-full" loading={action.pending} onClick={() => void verify()}>Verify email address</Button>
          ) : ready ? (
            <Alert>Open the verification link from your email, or request a new link below.</Alert>
          ) : null}
          {token && <div className="border-t border-slate-100 pt-5"><p className="mb-3 text-sm text-slate-500">Need another verification link?</p></div>}
          <EmailRequestForm verification />
        </div>
      )}
      <BackToLogin />
    </AuthFrame>
  );
}
