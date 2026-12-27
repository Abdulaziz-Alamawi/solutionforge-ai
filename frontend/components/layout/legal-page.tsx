import Link from "next/link";
import { Brand } from "./brand";

export function LegalPage({ title, sections }: { title: string; sections: { title: string; content: string }[] }) {
  return (
    <div className="min-h-screen px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-3xl">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <Brand />
          <Link href="/dashboard" className="text-sm font-medium text-indigo-600 hover:underline">Go to workspace</Link>
        </header>
        <main className="rounded-xl border border-slate-200 bg-white p-6 sm:p-10">
          <p className="mb-2 text-xs font-semibold tracking-wider text-indigo-600 uppercase">SolutionForge AI Beta</p>
          <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
          <div className="mt-8 space-y-7">
            {sections.map((section) => (
              <section key={section.title}>
                <h2 className="mb-2 text-lg font-semibold">{section.title}</h2>
                <p className="text-sm leading-7 text-slate-600">{section.content}</p>
              </section>
            ))}
          </div>
        </main>
        <footer className="mt-6 flex justify-center gap-5 text-xs text-slate-500">
          <Link href="/terms" className="hover:underline">Terms of Service</Link>
          <Link href="/privacy" className="hover:underline">Privacy Policy</Link>
        </footer>
      </div>
    </div>
  );
}
