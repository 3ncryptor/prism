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
  UNAVAILABLE: 503,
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
  return readValues(await request.json().catch(() => undefined), schema);
}

/** The same check for values that are not JSON, such as the fields of a form. */
export function readValues<T extends z.ZodType>(values: unknown, schema: T): z.infer<T> {
  const parsed = schema.safeParse(values);
  if (parsed.success) return parsed.data;

  const fields = Object.fromEntries(
    parsed.error.issues.filter((issue) => issue.path.length > 0).map((issue) => [issue.path.join("."), issue.message]),
  );
  throw new ApiError("INVALID", "Check the values you entered.", fields);
}
