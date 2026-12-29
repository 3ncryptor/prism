import { callApi } from "@/lib/http/postJson";
import type { OutcomeAnswer } from "@/lib/services/outcomeService";
import type { OutcomeInput, Stage, StopReason } from "@/lib/schemas/shortlist";
import { REASON_NAMES, STAGE_NAMES } from "@/lib/results/words";

/** What a company can say about a student: how far they got, or why they stopped. */
export type Event = Stage | StopReason;
export const EVENT_STAGES = ["INTERVIEWED", "OFFER", "ACCEPTED"] as const satisfies readonly Stage[];

const isStage = (event: Event): event is Stage => event in STAGE_NAMES;
export const eventWords = (event: Event): string => (isStage(event) ? STAGE_NAMES[event] : REASON_NAMES[event]);

type Who = { studentIds: string[] } | { pasted: string };

export const recordOutcome = (jobId: string, who: Who, event: Event, more: Partial<Pick<OutcomeInput, "on" | "isCorrection" | "lakhs">> = {}) =>
  callApi<OutcomeAnswer>("POST", `/api/admin/jobs/${jobId}/outcomes`, { ...who, ...(isStage(event) ? { stage: event } : { reason: event }), ...more });
