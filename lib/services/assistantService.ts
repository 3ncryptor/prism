import { randomUUID } from "node:crypto";
import { AiServiceError } from "@/lib/ai-client/client";
import { streamAi } from "@/lib/ai-client/stream";
import { assistantThreadRepository } from "@/lib/db/repositories/assistantThreadRepository";
import { checklistRepository } from "@/lib/db/repositories/checklistRepository";
import { jobRepository } from "@/lib/db/repositories/jobRepository";
import { runResultRepository } from "@/lib/db/repositories/runResultRepository";
import { userRepository } from "@/lib/db/repositories/userRepository";
import { levelOf, type Level } from "@/lib/results/marks";
import { ApiError } from "@/lib/http/errors";
import type { ErrorCode } from "@/lib/http/result";
import { logger } from "@/lib/logger";
import { aiEventSchema, type AiEvent, type AnsweredTurn, type AskInput, type SavedTurn, type ToolName } from "@/lib/schemas/assistant";
import type { ChecklistItem } from "@/lib/schemas/checklist";
import type { Job } from "@/lib/schemas/job";
import { JobNotFoundError } from "@/lib/services/jobService";
import { countQuestionsLeft, reserveQuestion } from "@/lib/services/rateLimitService";

/** The AI service stops by itself after 60 seconds of work. */
const ANSWER_TIMEOUT_MS = 90_000;
const TURNS_SHOWN = 50;
const MAX_QUOTE = 240;
const NOT_NOW = "The assistant can't answer right now. Ask again in a moment.";

/** A turn with what its short names stand for. S1 may be someone else in the next turn. */
export interface TurnView extends Omit<SavedTurn, "students" | "proof"> {
  students: { label: string; studentId: string; name: string }[];
  proof: { label: string; studentId: string; resumeId: string; title: string; quote: string }[];
}

export interface ThreadView {
  thread: { id: string; turns: TurnView[] } | null;
  /** Of the officer's questions of the last 24 hours. */
  questionsLeft: number;
  /** Questions about this job that the assistant can answer, to start with. */
  starters: string[];
}

/** One line of the answer. Steps come first, then one `answer` or one `error`. */
export type AssistantEvent =
  | { type: "step"; tool: ToolName }
  | { type: "answer"; threadId: string; turn: TurnView; questionsLeft: number }
  | { type: "error"; code: Extract<AiEvent, { type: "error" }>["code"]; message: string; retryAt: string | null };

/** The officer's last conversation about this job. */
export async function getThread(jobId: string, officerId: string): Promise<ThreadView> {
  const job = await findJob(jobId);
  const [thread, questionsLeft, checklist] = await Promise.all([
    assistantThreadRepository.findLatest({ jobId, officerId }, TURNS_SHOWN),
    countQuestionsLeft(officerId),
    checklistRepository.find(jobId, job.checklistVersion),
  ]);
  return {
    starters: startersFor(checklist?.items ?? []),
    thread: thread && { id: thread._id, turns: (await toViews(thread.turns)).flatMap((turn) => turn ?? []) },
    questionsLeft,
  };
}

/** Throws what can be refused before the answer starts. A question without an answer is not counted. */
export async function askAssistant(jobId: string, input: AskInput, officerId: string, signal: AbortSignal): Promise<AsyncGenerator<AssistantEvent>> {
  await findJob(jobId);
  const giveBack = await reserveQuestion(officerId);
  try {
    const events = await streamAi("/internal/assistant", {
      actor: { id: officerId, role: "ADMIN" },
      body: { jobId, ...input },
      schema: aiEventSchema,
      timeoutMs: ANSWER_TIMEOUT_MS,
      signal,
    });
    return follow(events, { jobId, officerId, threadId: input.threadId, giveBack, signal });
  } catch (error) {
    await giveBack();
    throw error instanceof AiServiceError ? toApiError(error) : error;
  }
}

interface Asked {
  jobId: string;
  officerId: string;
  threadId: string | undefined;
  giveBack: () => Promise<void>;
  signal: AbortSignal;
}

async function* follow(events: AsyncGenerator<AiEvent>, asked: Asked): AsyncGenerator<AssistantEvent> {
  try {
    for await (const event of events) {
      if (event.type === "step") {
        yield event;
        continue;
      }
      const last = event.type === "answer" ? await saveAnswer(event.turn, asked) : toErrorEvent(event);
      if (last.type === "error") await asked.giveBack();
      yield last;
      return;
    }
    throw new AiServiceError("The AI service stopped before it answered");
  } catch (error) {
    // The officer closed the panel. The question was asked, so it stays counted.
    if (asked.signal.aborted) return;
    logger.error({ err: error, jobId: asked.jobId }, "The assistant's answer broke off");
    await asked.giveBack();
    yield { type: "error", code: "UNAVAILABLE", message: NOT_NOW, retryAt: null };
  }
}

const toErrorEvent = ({ code, message, retryAt }: Extract<AiEvent, { type: "error" }>): AssistantEvent => ({
  type: "error",
  code,
  message,
  retryAt: retryAt ?? null,
});

/** Saved before it is shown, so what the officer reads is also there after a reload. */
async function saveAnswer(answered: AnsweredTurn, { jobId, officerId, threadId }: Asked): Promise<AssistantEvent> {
  const turn = { ...answered, id: randomUUID() };
  const savedIn = await assistantThreadRepository.addTurn({ jobId, officerId }, threadId, turn);
  // Looked up after saving. A resume deleted before this is missing here, and one deleted later takes the turn with it.
  const [view] = await toViews([turn]);
  if (!view) {
    await assistantThreadRepository.removeTurn(savedIn, turn.id);
    return { type: "error", code: "INTERNAL", message: "A student just deleted a resume this answer used. Ask again.", retryAt: null };
  }
  return { type: "answer", threadId: savedIn, turn: view, questionsLeft: await countQuestionsLeft(officerId) };
}

/** Null for a turn about a student or resume that is gone. */
async function toViews(turns: SavedTurn[]): Promise<(TurnView | null)[]> {
  const [users, entries] = await Promise.all([
    userRepository.findByIds([...new Set(turns.flatMap(({ students }) => students.map(({ studentId }) => studentId)))]),
    runResultRepository.findProof([...new Set(turns.flatMap(({ proof }) => proof.map(({ proofItemId }) => proofItemId)))]),
  ]);
  const nameOf = new Map(users.map(({ _id, name }) => [_id, name]));
  return turns.map((turn) => {
    const students = turn.students.flatMap(({ label, studentId }) => {
      const name = nameOf.get(studentId);
      return name === undefined ? [] : [{ label, studentId, name }];
    });
    const proof = turn.proof.flatMap(({ label, studentId, resumeId, proofItemId }) => {
      const entry = entries.get(proofItemId);
      return entry ? [{ label, studentId, resumeId, title: entry.title, quote: shorten(entry.text) }] : [];
    });
    const isWhole = students.length === turn.students.length && proof.length === turn.proof.length;
    return isWhole ? { ...turn, students, proof } : null;
  });
}

const shorten = (text: string) => (text.length > MAX_QUOTE ? `${text.slice(0, MAX_QUOTE).replace(/\s+\S*$/, "")}…` : text);

async function findJob(jobId: string): Promise<Job> {
  const job = await jobRepository.findById(jobId);
  if (!job) throw new JobNotFoundError();
  return job;
}

/** One for each thing the assistant can do with a requirement: search the proof, and preview a change. */
function startersFor(items: ChecklistItem[]): string[] {
  const [most, next] = [...items].sort((a, b) => RANK[levelOf(a)] - RANK[levelOf(b)]);
  const must = items.find((item) => levelOf(item) !== "NICE");
  return [
    ...(most ? [`Who used ${most.text} in real work?`] : []),
    ...(next ? [`Who used ${next.text} in a project but is not a good match?`] : []),
    ...(must ? [`What if ${must.text} becomes good to have?`] : []),
  ];
}

const RANK: Record<Level, number> = { CORE: 0, MUST: 1, NICE: 2 };

/** The AI service words these for the officer. Anything else is a fault of ours. */
const REFUSALS: Record<string, ErrorCode> = {
  INVALID: "INVALID",
  WHICH_STUDENT: "INVALID",
  NOT_FOUND: "NOT_FOUND",
  NO_RUN: "CONFLICT",
};

function toApiError(error: AiServiceError): ApiError {
  const code = REFUSALS[error.code];
  if (code) return new ApiError(code, error.message);
  logger.error({ err: error }, "The assistant could not be asked");
  return new ApiError("UNAVAILABLE", error.status === 503 ? error.message : NOT_NOW);
}
