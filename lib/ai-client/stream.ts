import type { z } from "zod";
import { AiServiceError, signedRequest, toError } from "@/lib/ai-client/client";
import type { Actor } from "@/lib/ai-client/sign";
import { getAiServiceUrl } from "@/lib/config/env";

interface StreamOptions<T> {
  actor: Actor;
  body: unknown;
  /** Checks each line. */
  schema: z.ZodType<T>;
  timeoutMs: number;
  /** Ends the work when nobody waits for the answer any more. */
  signal: AbortSignal;
}

/**
 * A signed call that answers with one JSON object per line. A refusal is thrown here, before the
 * first line, so the caller can still answer with a normal error.
 */
export async function streamAi<T>(path: string, { actor, body, schema, timeoutMs, signal }: StreamOptions<T>): Promise<AsyncGenerator<T>> {
  const response = await fetch(new URL(path, getAiServiceUrl()), {
    ...signedRequest("POST", path, body, actor),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
  }).catch((cause: unknown) => {
    throw new AiServiceError("The AI service did not answer", { cause });
  });
  if (!response.ok) throw toError(response.status, await response.json().catch(() => null));
  if (!response.body) throw new AiServiceError("The AI service sent an empty answer");
  return readLines(response.body, schema);
}

async function* readLines<T>(body: ReadableStream<Uint8Array>, schema: z.ZodType<T>): AsyncGenerator<T> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      const lines = (rest + decoder.decode(part.value, { stream: true })).split("\n");
      rest = lines.pop() ?? "";
      for (const line of lines) if (line.trim()) yield readLine(line, schema);
    }
  } finally {
    // Does nothing after the last line. Before it, this ends the call.
    await reader.cancel().catch(() => undefined);
  }
  if (rest.trim()) yield readLine(rest, schema);
}

function readLine<T>(line: string, schema: z.ZodType<T>): T {
  try {
    return schema.parse(JSON.parse(line));
  } catch (cause) {
    throw new AiServiceError("The AI service sent an unexpected answer", { cause });
  }
}
