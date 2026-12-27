import Link from "next/link";
import { CheckCircle2, FileSearch, Network, ShieldCheck } from "lucide-react";
import { Brand } from "@/components/layout/brand";

export function AuthFrame({ title, description, children, showCopyright = false }: { title: string; description: string; children: React.ReactNode; showCopyright?: boolean }) {
  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-[1fr_1.05fr]">
      <aside className="relative hidden overflow-hidden bg-[#0f172a] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-30"
          style={{ backgroundImage: "radial-gradient(circle at 20% 80%, #4f46e5 0, transparent 45%), radial-gradient(circle at 90% 10%, #312e81 0, transparent 40%)" }}
        />
        <div className="relative"><Brand dark /></div>
        <div className="relative max-w-lg">
          <p className="mb-4 text-xs font-semibold tracking-[0.18em] text-indigo-300 uppercase">Technology solutions engineering</p>
          <h2 className="text-4xl leading-tight font-semibold tracking-tight xl:text-5xl">
            From customer requirements to complete technical solutions.
          </h2>
          <p className="mt-5 max-w-md text-base leading-relaxed text-slate-300">
            Bring requirements, architecture, products, costs, and proposals together in one controlled workspace.
          </p>
          <div className="mt-10 space-y-4">
            {[
              { icon: FileSearch, text: "Trace requirements to their original sources" },
              { icon: Network, text: "Coordinate specialist agents across technology domains" },
              { icon: ShieldCheck, text: "Review and approve every deliverable before external use" },
            ].map(({ icon: Icon, text }) => (
              <div key={text} className="flex items-center gap-3 text-sm text-slate-200">
                <span className="rounded-lg border border-white/10 bg-white/5 p-2"><Icon className="size-4 text-indigo-300" /></span>
                {text}
              </div>
            ))}
          </div>
        </div>
        <p className="relative flex items-center gap-2 text-xs text-slate-400">
          <CheckCircle2 className="size-4" /> Private workspaces for every user and organization
        </p>
      </aside>
      <main className="flex flex-col px-5 py-6 sm:px-10">
        <div className="lg:hidden"><Brand /></div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-md">
            <h1 className="text-3xl font-semibold tracking-tight text-slate-950">{title}</h1>
            <p className="mt-2 mb-8 text-sm leading-relaxed text-slate-500">{description}</p>
            {children}
          </div>
        </div>
        <footer className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-slate-500">
          <span>SolutionForge AI · Beta</span>
          <Link href="/terms" className="hover:text-slate-900">Terms of Service</Link>
          <Link href="/privacy" className="hover:text-slate-900">Privacy Policy</Link>
          {showCopyright && (
            <div className="flex w-full flex-wrap items-center justify-center gap-x-5 gap-y-2 text-center">
              <span>© 2026 Abdulaziz Alamawi. All rights reserved.</span>
              <span lang="ar" dir="rtl">رؤية 2030</span>
            </div>
          )}
        </footer>
      </main>
    </div>
  );
}
