import type { z } from "zod";
import type { ErrorCode, Result } from "@/lib/http/result";

const STATUS: Record<ErrorCode, number> = {
  INVALID: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  QUOTA_REACHED: 503,
};

/** An error whose message is safe to show to the user. The route wrappers turn it into a JSON answer. */
export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function errorResponse(error: ApiError, headers?: HeadersInit): Response {
  const { code, message, fields } = error;
  const body: Result<never> = { ok: false, error: { code, message, ...(fields && { fields }) } };
  return Response.json(body, { status: STATUS[code], headers });
}

/** Reads and checks a JSON body. Throws INVALID with a message for each wrong field. */
export async function readJson<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  const body: unknown = await request.json().catch(() => undefined);
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;

  const fields = Object.fromEntries(
    parsed.error.issues.filter((issue) => issue.path.length > 0).map((issue) => [issue.path.join("."), issue.message]),
  );
  throw new ApiError("INVALID", "Check the values you entered.", fields);
}
