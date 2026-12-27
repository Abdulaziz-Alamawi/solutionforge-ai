export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code = "",
    public details: unknown = null,
    public requestId: string | null = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

interface Options {
  method?: Method;
  body?: unknown;
  signal?: AbortSignal;
}

export function queryString(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  }
  const result = search.toString();
  return result ? `?${result}` : "";
}

async function send(path: string, options: Options = {}): Promise<Response> {
  const method = options.method || "GET";
  const headers = new Headers({ Accept: "application/json, */*" });
  if (method !== "GET") headers.set("X-SolutionForge-CSRF", "1");
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      headers,
      body,
      credentials: "same-origin",
      cache: "no-store",
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError("Unable to reach the server. Check your connection and try again.", 0, "network_error");
  }

  if (!response.ok) {
    let payload: {
      error?: { code?: string; message?: string; details?: unknown; request_id?: string };
      detail?: unknown;
    } | null = null;
    try {
      payload = await response.json();
    } catch {
      // The server may return a non-JSON error page.
    }
    const error = payload?.error;
    let message = error?.message || (typeof payload?.detail === "string" ? payload.detail : "");
    if (!message) message = `The request failed (${response.status}). Please try again.`;
    if (Array.isArray(error?.details)) {
      const details = error.details
        .map((item: unknown) => {
          if (typeof item === "string") return item;
          if (item && typeof item === "object") {
            const detail = item as { field?: string; message?: string };
            return [detail.field?.replace(/_/g, " "), detail.message].filter(Boolean).join(": ");
          }
          return "";
        })
        .filter(Boolean);
      if (details.length) message += ` ${details.join(". ")}`;
    }
    const code = error?.code || "";
    if (
      typeof window !== "undefined" &&
      (response.status === 401 || code === "account_inactive" || code === "organization_access_denied") &&
      !path.startsWith("/auth/login") &&
      !(path === "/auth/me" && method === "GET")
    ) {
      window.dispatchEvent(new CustomEvent("solutionforge:session-ended"));
    }
    throw new ApiError(
      message,
      response.status,
      code,
      error?.details,
      error?.request_id || response.headers.get("x-request-id"),
    );
  }
  return response;
}

export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const response = await send(path, options);
  if (options.method && options.method !== "GET" && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("solutionforge:mutated", { detail: { path } }));
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError("The server returned an unreadable response.", response.status, "invalid_response");
  }
}

export const get = <T,>(path: string, signal?: AbortSignal) => api<T>(path, { signal });
export const post = <T,>(path: string, body?: unknown) => api<T>(path, { method: "POST", body });
export const put = <T,>(path: string, body: unknown) => api<T>(path, { method: "PUT", body });
export const patch = <T,>(path: string, body: unknown) => api<T>(path, { method: "PATCH", body });
export const remove = <T,>(path: string) => api<T>(path, { method: "DELETE" });

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function download(path: string, fallbackName: string) {
  const response = await send(path);
  const disposition = response.headers.get("content-disposition") || "";
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  const plain = disposition.match(/filename="([^"]+)"/i);
  let filename = plain?.[1] || fallbackName;
  if (encoded) {
    try {
      filename = decodeURIComponent(encoded[1]);
    } catch {
      filename = fallbackName;
    }
  }
  saveBlob(await response.blob(), filename);
}
