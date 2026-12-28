const KEY = "solutionforge.case";

export function rememberCase(projectId: string) {
  if (typeof window === "undefined" || !projectId) return;
  window.sessionStorage.setItem(KEY, projectId);
}

export function currentCase() {
  if (typeof window === "undefined") return "";
  return window.sessionStorage.getItem(KEY) || "";
}

export function clearCase() {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(KEY);
}

export function caseQuery(projectId?: string) {
  const id = projectId || currentCase();
  return id ? `?project=${encodeURIComponent(id)}` : "";
}
