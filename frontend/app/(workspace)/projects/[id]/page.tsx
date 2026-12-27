import { Suspense } from "react";
import { ProjectWorkspace } from "@/features/projects/workspace";
import { Loading } from "@/components/shared/resource";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<Loading />}>
      <ProjectWorkspace id={id} />
    </Suspense>
  );
}
