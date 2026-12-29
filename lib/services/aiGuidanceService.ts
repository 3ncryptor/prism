import { AiServiceError, callAi } from "@/lib/ai-client/client";
import { userRepository } from "@/lib/db/repositories/userRepository";
import { ApiError } from "@/lib/http/errors";
import { logger } from "@/lib/logger";
import { aiTasksSchema, aiTrialSchema, type AiTasks, type AiTrial, type GuidanceInput } from "@/lib/schemas/aiGuidance";
import { recordAudit } from "@/lib/services/auditService";

/** Longer than the AI service gives itself for one trial. */
const TRIAL_TIMEOUT_MS = 58_000;
const PASSED_ON = ["INVALID", "CONFLICT", "UNAVAILABLE"] as const;

export interface GuidanceVersion {
  version: number;
  text: string;
  /** Null for the version that came with Prism. */
  by: string | null;
  at: Date | null;
}

export interface AiTaskView extends Omit<AiTasks["tasks"][number], "versions"> {
  /** Newest first. Empty for a task that nobody can guide. */
  versions: GuidanceVersion[];
}

const actorOf = (officerId: string) => ({ id: officerId, role: "ADMIN" as const });

/** Everything the AI is told, or null while the AI service can't be reached. */
export async function listAiTasks(officerId: string): Promise<AiTaskView[] | null> {
  try {
    const { tasks } = await callAi("get", "/internal/ai-tasks", { actor: actorOf(officerId), schema: aiTasksSchema });
    return await withNames(tasks);
  } catch (error) {
    if (!(error instanceof AiServiceError)) throw error;
    logger.error({ err: error }, "The AI instructions could not be read");
    return null;
  }
}

/** Runs the text on made-up samples. Nothing changes yet. */
export async function tryGuidance(input: GuidanceInput, officerId: string): Promise<AiTrial> {
  const options = { actor: actorOf(officerId), body: input, schema: aiTrialSchema, timeoutMs: TRIAL_TIMEOUT_MS };
  return callAi("post", "/internal/ai-guidance/try", options).catch(passOn);
}

/** Refused by the AI service unless this exact text has passed a trial. */
export async function applyGuidance(input: GuidanceInput, officerId: string): Promise<void> {
  await callAi("post", "/internal/ai-guidance", { actor: actorOf(officerId), body: input, schema: aiTasksSchema }).catch(passOn);
  await recordAudit({ action: "AI_GUIDANCE_CHANGED", actorId: officerId, targetId: input.task });
}

async function withNames(tasks: AiTasks["tasks"]): Promise<AiTaskView[]> {
  const ids = [...new Set(tasks.flatMap(({ versions }) => versions.flatMap(({ by }) => (by ? [by] : []))))];
  const nameOf = new Map((await userRepository.findByIds(ids)).map(({ _id, name }) => [_id, name]));
  return tasks.map((task) => ({
    ...task,
    versions: task.versions.map(({ version, text, by, at }) => ({
      version,
      text,
      by: by ? (nameOf.get(by) ?? "Someone who has left") : null,
      at: at ? new Date(at) : null,
    })),
  }));
}

/** The AI service writes these messages for people. Anything else stays in the log. */
function passOn(error: unknown): never {
  if (!(error instanceof AiServiceError)) throw error;
  const code = PASSED_ON.find((one) => one === error.code);
  if (code && error.status !== null) throw new ApiError(code, error.message, code === "INVALID" ? { text: error.message } : undefined);
  logger.error({ err: error }, "Guidance for the AI could not be tried or saved");
  throw new ApiError("UNAVAILABLE", "The AI service did not answer. Nothing was changed. Try again.");
}
