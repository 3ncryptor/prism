import type { Result } from "@/lib/http/result";

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** Calls the web API from the browser. Never throws: a lost connection comes back as an error result. */
export async function callApi<T>(method: Method, path: string, body?: unknown): Promise<Result<T>> {
  // The browser sets the header of a form itself, because it holds the form's separator.
  const isForm = body instanceof FormData;
  try {
    const response = await fetch(path, {
      method,
      headers: isForm || body === undefined ? undefined : { "Content-Type": "application/json" },
      body: isForm ? body : JSON.stringify(body),
    });
    return (await response.json()) as Result<T>;
  } catch {
    return { ok: false, error: { code: "INTERNAL", message: "Something went wrong. Check your connection and try again." } };
  }
}

export function postJson<T>(path: string, body: unknown): Promise<Result<T>> {
  return callApi("POST", path, body);
}
