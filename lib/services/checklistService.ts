import type { ClientSession } from "mongodb";
import { z } from "zod";
import { AiServiceError, callAi } from "@/lib/ai-client/client";
import type { components } from "@/lib/ai-client/types";
import { inTransaction } from "@/lib/db/client";
import { checklistRepository } from "@/lib/db/repositories/checklistRepository";
import { jobRepository } from "@/lib/db/repositories/jobRepository";
import { ApiError } from "@/lib/http/errors";
import { logger } from "@/lib/logger";
import type { Checklist, ChecklistInput, ChecklistItem, ChecklistItemInput, Rule } from "@/lib/schemas/checklist";
import { recordAudit } from "@/lib/services/auditService";
import { draftStateOf, isWorking } from "@/lib/services/draftStage";
import { findRecords, JobNotFoundError, toChecklistView, type ChecklistView, type JobRecords } from "@/lib/services/jobService";
import { getSkills } from "@/lib/services/skillService";

export type ChecklistPreview = components["schemas"]["ChecklistPreview"];

type Seen = Pick<ChecklistInput, "version" | "revision">;

const PREVIEW_TIMEOUT_MS = 5_000;
const count = z.number();
const choice = <T extends z.ZodType>(value: T) => z.array(z.object({ value, adds: count }));
const previewSchema: z.ZodType<ChecklistPreview> = z.object({
  students: count,
  eligible: count,
  unknown: count,
  excluded: count,
  rules: z.array(
    z.object({ rule: z.enum(["BATCH", "MIN_CGPA", "BRANCH", "MIN_EXPERIENCE_MONTHS"]), only: count, unknown: count }),
  ),
  several: count,
  cgpa: choice(z.number()),
  branches: choice(z.string()),
  batches: choice(z.number()),
});

/** Someone else saved or approved it since this officer's page was loaded. Nothing was written. */
export class ChecklistChangedError extends ApiError {
  constructor() {
    super("CONFLICT", "Someone else on the team changed these criteria while you were editing.");
    this.name = "ChecklistChangedError";
  }
}

/** Saves the officer's items and rules. Editing an approved version makes the next one, as a draft. */
export async function saveChecklist(jobId: string, input: ChecklistInput, officerId: string): Promise<ChecklistView> {
  await checkSkills(input.items);
  const saved = await inTransaction(async (session) => {
    const { checklist, queueJob } = await findSeen(jobId, input, session);
    const content = { items: withQuotes(input.items, checklist.items), rules: input.rules };
    if (checklist.status === "APPROVED") {
      const version = await checklistRepository.createNext(checklist, content, session);
      await jobRepository.setChecklistVersion(jobId, version, session);
      return findVersion(jobId, version, session);
    }
    const isSaved = await checklistRepository.saveDraft(checklist, content, queueJob?._id ?? null, session);
    if (!isSaved) throw new ChecklistChangedError();
    await jobRepository.setChecklistVersion(jobId, checklist.version, session);
    return findVersion(jobId, checklist.version, session);
  });
  await recordAudit({ action: "CHECKLIST_EDITED", actorId: officerId, targetId: saved._id });
  return toChecklistView(saved);
}

/** Freezes the version the officer looked at. Approving the same one twice is fine. */
export async function approveChecklist(jobId: string, seen: Seen, officerId: string): Promise<ChecklistView> {
  const { approved, isNew } = await inTransaction(async (session) => {
    const { checklist } = await findSeen(jobId, seen, session);
    if (checklist.status === "APPROVED") return { approved: checklist, isNew: false };
    if (!checklist.items.some(({ kind }) => kind === "MUST")) {
      throw new ApiError("INVALID", "Add at least one must-have before approving.");
    }
    if (!(await checklistRepository.approve(checklist, officerId, session))) throw new ChecklistChangedError();
    await jobRepository.setChecklistVersion(jobId, checklist.version, session);
    return { approved: await findVersion(jobId, checklist.version, session), isNew: true };
  });
  if (isNew) await recordAudit({ action: "CHECKLIST_APPROVED", actorId: officerId, targetId: approved._id });
  return toChecklistView(approved);
}

/** Who these rules let in. Counted by the AI service, which has the only copy of the rules' logic. */
export async function previewRules(jobId: string, rules: Rule[], officerId: string): Promise<ChecklistPreview> {
  if (!(await jobRepository.findById(jobId))) throw new JobNotFoundError();
  return countApplicants(rules, officerId);
}

/** The same count for rules that belong to no job. */
export async function countApplicants(rules: Rule[], officerId: string): Promise<ChecklistPreview> {
  try {
    return await callAi("post", "/internal/checklists/preview", {
      actor: { id: officerId, role: "ADMIN" },
      body: { rules },
      schema: previewSchema,
      timeoutMs: PREVIEW_TIMEOUT_MS,
    });
  } catch (error) {
    if (!(error instanceof AiServiceError)) throw error;
    logger.error({ err: error }, "Students could not be counted");
    throw new ApiError("INTERNAL", "Students can't be counted right now. Your criteria are not affected.");
  }
}

/** The current checklist, if it may be changed and is still the one the officer saw. */
async function findSeen(jobId: string, seen: Seen, session: ClientSession): Promise<JobRecords> {
  const records = await findRecords(jobId, session);
  const { checklist, queueJob } = records;
  if (isWorking(draftStateOf(checklist, queueJob).stage)) {
    throw new ApiError("CONFLICT", "Prism is still drafting these criteria. Wait until they are ready.");
  }
  if (checklist.version !== seen.version || checklist.revision !== seen.revision) throw new ChecklistChangedError();
  return records;
}

async function findVersion(jobId: string, version: number, session: ClientSession): Promise<Checklist> {
  const checklist = await checklistRepository.find(jobId, version, session);
  if (!checklist) throw new JobNotFoundError();
  return checklist;
}

/** The quote is the JD's own sentence, so it is never taken from the browser. */
function withQuotes(items: ChecklistItemInput[], before: ChecklistItem[]): ChecklistItem[] {
  const quotes = new Map(before.map(({ id, jdQuote }) => [id, jdQuote]));
  return items.map((item) => ({ ...item, jdQuote: quotes.get(item.id) ?? null }));
}

/** A name that isn't on the list would never be found in a resume, and nobody would notice. */
async function checkSkills(items: ChecklistItemInput[]): Promise<void> {
  const known = new Set((await getSkills()).map(({ name }) => name));
  const problems = items.flatMap(({ skills, acceptEquivalents }, index) =>
    [...skills, ...acceptEquivalents]
      .filter((name) => !known.has(name))
      .map((name) => [`items.${index}.skills`, `"${name}" is not on the skill list.`]),
  );
  if (problems.length > 0) throw new ApiError("INVALID", "Check the values you entered.", Object.fromEntries(problems));
}
