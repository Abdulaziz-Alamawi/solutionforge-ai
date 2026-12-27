import { WizardPage } from "@/features/projects/wizard";
import { Suspense } from "react";
import { Loading } from "@/components/shared/resource";

export default function Page() {
  return <Suspense fallback={<Loading />}><WizardPage /></Suspense>;
}
