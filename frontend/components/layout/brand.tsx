import Link from "next/link";
import { Layers3 } from "lucide-react";
import { cn } from "@/lib/utils";

export function Brand({ dark = false, href = "/" }: { dark?: boolean; href?: string }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2.5 font-semibold tracking-tight", dark ? "text-white" : "text-slate-950")}>
      <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm">
        <Layers3 className="size-5" aria-hidden="true" />
      </span>
      <span className="text-[17px]">
        SolutionForge <span className={dark ? "text-indigo-300" : "text-indigo-600"}>AI</span>
      </span>
    </Link>
  );
}
