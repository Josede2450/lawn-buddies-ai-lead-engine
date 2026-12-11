// Thin client for the FastAPI backend (proxied at /api by next.config.ts).
// Auth uses an HttpOnly cookie; every request sends the CSRF header the backend requires.

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

type Options = Omit<RequestInit, "body"> & { body?: unknown; form?: FormData };

export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const { body, form, headers, ...rest } = opts;
  const init: RequestInit = {
    credentials: "same-origin",
    ...rest,
    headers: {
      "X-Requested-With": "lead-engine",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
  };
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new ApiError(0, "Cannot reach the backend. Is the API server running on port 8000?");
  }
  if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("/api/auth/login")) {
    const p = window.location.pathname;
    // Public pages (the assistant at "/", /chat, /login) never bounce to the login screen.
    if (p !== "/" && !p.startsWith("/login") && !p.startsWith("/chat")) {
      // Full page load on purpose: an expired session should drop all client state.
      window.location.assign(new URL("/login", window.location.origin));
    }
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const d = data as { detail?: unknown; errors?: { field: string; message: string }[] } | null;
    let msg = typeof d?.detail === "string" ? d.detail : `Request failed (${res.status})`;
    if (d?.errors?.length) msg += ": " + d.errors.map((e) => `${e.field || "input"} — ${e.message}`).join("; ");
    if (res.status >= 500 && res.status !== 503 && !d?.detail) msg = "The backend returned an error. Is it running?";
    throw new ApiError(res.status, msg, data);
  }
  return data as T;
}

export const get = <T,>(p: string) => api<T>(p);
export const post = <T,>(p: string, body?: unknown) => api<T>(p, { method: "POST", body: body ?? {} });
export const put = <T,>(p: string, body: unknown) => api<T>(p, { method: "PUT", body });
export const patch = <T,>(p: string, body: unknown) => api<T>(p, { method: "PATCH", body });
export const del = <T,>(p: string) => api<T>(p, { method: "DELETE" });
export const upload = <T,>(p: string, file: File) => {
  const form = new FormData();
  form.append("file", file);
  return api<T>(p, { method: "POST", form });
};

export function qs(params: Record<string, string | number | undefined | null>) {
  const s = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") s.set(k, String(v));
  });
  const str = s.toString();
  return str ? `?${str}` : "";
}
