"use client";

import { ErrorState } from "@/components/shared/resource";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto max-w-xl p-8">
      <ErrorState error={new Error(error.message || "This page could not be displayed.")} retry={reset} />
    </main>
  );
}
