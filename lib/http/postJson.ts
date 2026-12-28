import type { Result } from "@/lib/http/result";

/** Posts to the web API from the browser. Never throws: a lost connection comes back as an error result. */
export async function postJson<T>(path: string, body: unknown): Promise<Result<T>> {
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return (await response.json()) as Result<T>;
  } catch {
    return { ok: false, error: { code: "INTERNAL", message: "Something went wrong. Try again." } };
  }
}
