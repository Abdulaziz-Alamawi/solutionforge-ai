"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { ApiError, get, post } from "@/services/api";
import type { User } from "@/types/api";
import { ErrorState, Loading } from "@/components/shared/resource";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";

interface SessionContextValue {
  user: User;
  setUser: (user: User) => void;
  logout: () => Promise<void>;
}

const SessionContext = React.createContext<SessionContextValue | null>(null);

export function useSession() {
  const context = React.useContext(SessionContext);
  if (!context) throw new Error("useSession requires an authenticated layout.");
  return context;
}

export function ProtectedSession({ children, admin = false }: { children: React.ReactNode; admin?: boolean }) {
  const router = useRouter();
  const [user, setUser] = React.useState<User | null>(null);
  const [error, setError] = React.useState<Error | null>(null);
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    const controller = new AbortController();
    const redirect = (expired = false) => {
      const next = window.location.pathname + window.location.search;
      router.replace(`/login?next=${encodeURIComponent(next)}${expired ? "&expired=1" : ""}`);
    };
    get<User>("/auth/me", controller.signal)
      .then(setUser)
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        if (
          caught instanceof ApiError &&
          (caught.status === 401 || caught.code === "account_inactive" || caught.code === "organization_access_denied")
        ) {
          redirect(caught.code === "session_expired");
        } else {
          setError(caught instanceof Error ? caught : new Error("Unable to verify your session."));
        }
      });
    const ended = () => {
      setUser(null);
      redirect(true);
    };
    window.addEventListener("solutionforge:session-ended", ended);
    return () => {
      controller.abort();
      window.removeEventListener("solutionforge:session-ended", ended);
    };
  }, [router, attempt]);

  const logout = React.useCallback(async () => {
    await post("/auth/logout");
    setUser(null);
    router.replace("/login");
    router.refresh();
  }, [router]);

  const value = React.useMemo(() => (user ? { user, setUser, logout } : null), [user, logout]);

  if (error) {
    return (
      <div className="mx-auto max-w-lg p-8">
        <ErrorState error={error} retry={() => { setError(null); setAttempt((value) => value + 1); }} />
      </div>
    );
  }
  if (!value) {
    return (
      <div className="mx-auto max-w-5xl p-8">
        <Loading />
      </div>
    );
  }
  if (admin && value.user.role !== "admin") {
    return (
      <main className="mx-auto max-w-xl p-8">
        <EmptyState
          icon={ShieldAlert}
          title="Administrator access required"
          description="Your account does not have permission to open the administration area."
          action={
            <Button asChild>
              <Link href="/dashboard">Return to dashboard</Link>
            </Button>
          }
        />
      </main>
    );
  }
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
