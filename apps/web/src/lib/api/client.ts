import type { ApiErrorResponse } from "@reference-vault/shared";

export const getApiBaseUrl = (): string => {
  if (typeof window !== "undefined") {
    if (
      ("__TAURI_INTERNALS__" in window || "__TAURI__" in window) ||
      window.location.protocol === "tauri:" ||
      window.location.hostname === "tauri.localhost" ||
      (window.location.protocol === "https:" && window.location.hostname.includes("tauri"))
    ) {
      return "http://127.0.0.1:4320";
    }
  }
  return "";
};

export const apiUrl = (path: string): string => {
  const base = getApiBaseUrl();
  if (!base) return path;
  return `${base}${path.startsWith("/") ? "" : "/"}${path}`;
};

// Automatically intercept global fetch for relative /api paths when running in Tauri webview
if (typeof window !== "undefined") {
  const isTauriEnv =
    "__TAURI_INTERNALS__" in window ||
    "__TAURI__" in window ||
    window.location.protocol === "tauri:" ||
    window.location.hostname === "tauri.localhost" ||
    (window.location.protocol === "https:" && window.location.hostname.includes("tauri"));

  if (isTauriEnv) {
    const originalFetch = window.fetch;
    window.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
      if (typeof input === "string" && input.startsWith("/api")) {
        input = `http://127.0.0.1:4320${input}`;
      } else if (input instanceof URL && input.pathname.startsWith("/api")) {
        input = new URL(`http://127.0.0.1:4320${input.pathname}${input.search}`);
      }
      return originalFetch.call(this, input, init);
    };
  }
}

export class ApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiError";
  }
}
