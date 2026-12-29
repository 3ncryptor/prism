import { z } from "zod";
import { getAiServiceSecret, getAiServiceUrl } from "@/lib/config/env";
import { signedHeaders, type Actor } from "@/lib/ai-client/sign";
import type { components, paths } from "@/lib/ai-client/types";
import { logger } from "@/lib/logger";

const HEALTH_TIMEOUT_MS = 3_000;
const DEFAULT_TIMEOUT_MS = 10_000;
const WAKE_TIMEOUT_MS = 30_000;

export type AiHealth = components["schemas"]["Health"];

const aiHealthSchema: z.ZodType<AiHealth> = z.object({
  status: z.enum(["ok", "degraded"]),
  database: z.enum(["ok", "down"]),
});

const errorBodySchema = z.object({
  error: z.object({ code: z.string(), message: z.string(), fields: z.record(z.string(), z.string()).nullish() }),
});

interface AiServiceErrorDetails extends ErrorOptions {
  code?: string;
  status?: number;
  fields?: Record<string, string>;
}

/** Thrown when a call fails. `UNAVAILABLE` means there was no usable answer. */
export class AiServiceError extends Error {
  readonly code: string;
  readonly status: number | null;
  readonly fields?: Record<string, string>;

  constructor(message: string, { code = "UNAVAILABLE", status, fields, cause }: AiServiceErrorDetails = {}) {
    super(message, { cause });
    this.name = "AiServiceError";
    this.code = code;
    this.status = status ?? null;
    this.fields = fields;
  }
}

type Method = "get" | "post";
type PathWith<M extends Method> = {
  [P in keyof paths]: paths[P][M] extends { responses: unknown } ? P : never;
}[keyof paths];
type BodyOf<Operation> = Operation extends { requestBody: { content: { "application/json": infer Body } } }
  ? { body: Body }
  : { body?: undefined };
type AnswerOf<Operation> = Operation extends { responses: { 200: { content: { "application/json": infer Answer } } } }
  ? Answer
  : never;

type CallOptions<Operation> = BodyOf<Operation> & {
  actor: Actor;
  /** Checks the answer when the code runs. TypeScript refuses a schema that differs from the generated type. */
  schema: z.ZodType<AnswerOf<Operation>>;
  timeoutMs?: number;
};

/** A signed call. Paths, input and output are typed from the AI service itself: run `npm run types:ai` after changing it. */
export async function callAi<M extends Method, P extends PathWith<M>>(
  method: M,
  path: P,
  options: CallOptions<paths[P][M]>,
): Promise<AnswerOf<paths[P][M]>> {
  const request = signedRequest(method.toUpperCase(), path, options.body, options.actor);
  return send(path, request, options.schema, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
}

export function signedRequest(method: string, path: string, content: unknown, actor: Actor): RequestInit {
  const body = content === undefined ? "" : JSON.stringify(content);
  const headers = signedHeaders(getAiServiceSecret(), { method, path, body, actor });
  return body ? { method, body, headers: { ...headers, "content-type": "application/json" } } : { method, headers };
}

/** The one unsigned route: it shows only up or down. */
export async function getAiHealth(): Promise<AiHealth> {
  return send("/internal/health", {}, aiHealthSchema, HEALTH_TIMEOUT_MS);
}

/** After a quiet spell the service needs about 10 s to start. Never throws: nothing waits for it. */
export async function wakeAi(): Promise<void> {
  try {
    await send("/internal/health", {}, aiHealthSchema, WAKE_TIMEOUT_MS);
  } catch (error) {
    logger.warn({ err: error }, "The AI service did not wake up");
  }
}

async function send<T>(path: string, request: RequestInit, schema: z.ZodType<T>, timeoutMs: number): Promise<T> {
  const url = new URL(path, getAiServiceUrl());
  let response: Response;
  let answer: unknown;
  try {
    // A signature is for one address, so a redirect is never followed.
    response = await fetch(url, {
      ...request,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    answer = await response.json();
  } catch (error) {
    throw new AiServiceError("The AI service did not answer", { cause: error });
  }

  if (!response.ok) throw toError(response.status, answer);
  const parsed = schema.safeParse(answer);
  if (!parsed.success) throw new AiServiceError("The AI service sent an unexpected answer", { cause: parsed.error });
  return parsed.data;
}

export function toError(status: number, answer: unknown): AiServiceError {
  const parsed = errorBodySchema.safeParse(answer);
  if (!parsed.success) return new AiServiceError(`The AI service answered with status ${status}`, { status });
  const { code, message, fields } = parsed.data.error;
  return new AiServiceError(message, { code, status, fields: fields ?? undefined });
}
