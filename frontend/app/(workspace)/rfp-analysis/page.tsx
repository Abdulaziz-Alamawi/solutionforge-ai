import { ModulePage } from "@/features/projects/module-page";
import { Suspense } from "react";
import { Loading } from "@/components/shared/resource";

export default function Page() {
  return <Suspense fallback={<Loading />}><ModulePage kind="requirements" /></Suspense>;
}
