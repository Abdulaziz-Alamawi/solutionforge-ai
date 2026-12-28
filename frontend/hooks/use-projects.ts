"use client";

import { useCallback, useEffect, useState } from "react";
import { get } from "@/services/api";
import type { Project, ProjectList } from "@/types/api";

export function useAllProjects(includeArchived = false) {
  const [data, setData] = useState<Project[]>();
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    async function fetchGroup(archived: boolean) {
      const projects: Project[] = [];
      let offset = 0;
      while (true) {
        const page = await get<ProjectList>(`/projects?archived=${archived}&limit=200&offset=${offset}`, controller.signal);
        projects.push(...page.items);
        offset += page.items.length;
        if (!page.items.length || offset >= page.total) break;
      }
      return projects;
    }
    Promise.all([fetchGroup(false), includeArchived ? fetchGroup(true) : Promise.resolve([])])
      .then(([active, archived]) => {
        if (!controller.signal.aborted) {
          setData([...active, ...archived]);
          setError(null);
        }
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) setError(caught instanceof Error ? caught : new Error("Unable to load projects."));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [includeArchived, version]);

  useEffect(() => {
    const changed = (event: Event) => {
      const path = (event as CustomEvent<{ path?: string }>).detail?.path;
      if (!path || path === "/projects" || /^\/projects\/[^/]+(\/(archive|restore|analyze|continue))?$/.test(path)) reload();
    };
    window.addEventListener("solutionforge:mutated", changed);
    window.addEventListener("solutionforge:refresh", reload);
    return () => {
      window.removeEventListener("solutionforge:mutated", changed);
      window.removeEventListener("solutionforge:refresh", reload);
    };
  }, [reload]);

  return { data, error, loading, reload };
}
