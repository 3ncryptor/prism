import { z } from "zod";
import type { components } from "@/lib/ai-client/types";

/** What the AI service answers (ai/prism/models/assistant.py) and what `assistantThreads` keeps of it. */

const MAX_QUESTION = 500;

export const askInputSchema = z.object({
  message: z.string("Write a question.").trim().min(1, "Write a question.").max(MAX_QUESTION, `Use at most ${MAX_QUESTION} characters.`),
  /** Missing for a new conversation. */
  threadId: z.string().regex(/^[\w-]{1,64}$/, "Start a new conversation.").optional(),
});
export type AskInput = z.infer<typeof askInputSchema>;

const toolSchema = z.enum(["searchProof", "getResult", "compareStudents", "previewChange"]);
export type ToolName = z.infer<typeof toolSchema>;

const turnFields = {
  runId: z.string(),
  /** With S1 in place of a name, as the AI saw it. */
  question: z.string(),
  answer: z.string(),
  outcome: z.enum(["ANSWERED", "NO_PROOF", "TABLE", "STOPPED"]),
  students: z.array(z.object({ label: z.string(), studentId: z.string() })),
  proof: z.array(z.object({ label: z.string(), proofItemId: z.string(), studentId: z.string(), resumeId: z.string() })),
  steps: z.array(toolSchema),
  table: z.object({ columns: z.array(z.string()), rows: z.array(z.array(z.string())) }).nullable(),
  changes: z.array(z.object({ itemId: z.string(), to: z.enum(["MUST", "CORE", "NICE", "REMOVE"]) })),
  studentsSearched: z.number().nullable(),
  /** The AI instructions it was answered with. Missing on older turns. */
  prompt: z.string().default(""),
};

const eventSchemas = {
  step: z.object({ type: z.literal("step"), tool: toolSchema }) satisfies z.ZodType<components["schemas"]["StepEvent"]>,
  answer: z.object({ type: z.literal("answer"), turn: z.object({ ...turnFields, askedAt: z.coerce.date() }) }),
  error: z.object({
    type: z.literal("error"),
    code: z.enum(["QUOTA_REACHED", "BUSY", "UNAVAILABLE", "INTERNAL"]),
    message: z.string(),
    retryAt: z.string().nullish(),
  }) satisfies z.ZodType<components["schemas"]["ErrorEvent"]>,
};
/** One line of the AI service's answer. */
export const aiEventSchema = z.discriminatedUnion("type", [eventSchemas.step, eventSchemas.answer, eventSchemas.error]);
export type AiEvent = z.infer<typeof aiEventSchema>;
export type AnsweredTurn = Extract<AiEvent, { type: "answer" }>["turn"];

const savedTurnSchema = z.object({ ...turnFields, id: z.string(), askedAt: z.date() });
export type SavedTurn = z.infer<typeof savedTurnSchema>;

/** One conversation of one officer about one job, in `assistantThreads`. ai/prism/store/assistant.py reads it. */
export const assistantThreadSchema = z.object({
  _id: z.string(),
  jobId: z.string(),
  officerId: z.string(),
  turns: z.array(savedTurnSchema),
  createdAt: z.date(),
  updatedAt: z.date(),
});
export type AssistantThread = z.infer<typeof assistantThreadSchema>;
