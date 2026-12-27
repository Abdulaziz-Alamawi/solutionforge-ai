import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-xl flex-col items-center px-4 py-20 text-center">
      <FileQuestion className="mb-4 size-8 text-indigo-600" aria-hidden="true" />
      <h1 className="text-lg font-semibold">Page not found</h1>
      <p className="mt-2 mb-5 text-sm text-slate-500">The page you requested does not exist or has moved.</p>
      <Button asChild><Link href="/dashboard">Go to dashboard</Link></Button>
    </main>
  );
}
