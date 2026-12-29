export type ErrorCode =
  | "INVALID"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "QUOTA_REACHED"
  | "UNAVAILABLE"
  | "INTERNAL";

/** The body of every JSON answer from the web API (buildPlan.md section 22). */
export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string; fields?: Record<string, string> } };

export function ok<T>(data: T, status = 200): Response {
  return Response.json({ ok: true, data } satisfies Result<T>, { status });
}
