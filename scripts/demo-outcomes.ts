/** Made-up shortlists and company answers for the demo. They show that the pages work, not that anything is true. */
import { getDb } from "@/lib/db/client";
import { runRepository } from "@/lib/db/repositories/runRepository";
import { runResultRepository } from "@/lib/db/repositories/runResultRepository";
import { campusDay } from "@/lib/format/campusTime";
import type { Group } from "@/lib/schemas/run";
import { STAGES, stageRank, type Stage, type StopReason } from "@/lib/schemas/shortlist";
import { recordOutcomes } from "@/lib/services/outcomeService";
import { needsReason, saveEntry } from "@/lib/services/shortlistService";

const SENT_PER_JOB = 12;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Days between two jobs, and from one stage to the next. */
const JOB_GAP = 9;
const STAGE_GAP = 6;
const UPLOADED_BEFORE = 3;

interface Answer {
  stage: Stage;
  reason?: StopReason;
}
/** One answer per place on a shortlist. Some have no reason, as in real life. */
const ANSWERS: Answer[] = [
  { stage: "ACCEPTED" }, { stage: "INTERVIEWED", reason: "INTERVIEW_DEPTH" }, { stage: "OFFER" }, { stage: "SENT", reason: "TEST" },
  { stage: "ACCEPTED" }, { stage: "INTERVIEWED", reason: "COMMUNICATION" }, { stage: "SENT", reason: "TEST" }, { stage: "INTERVIEWED", reason: "INTERVIEW_DEPTH" },
  { stage: "SENT" }, { stage: "INTERVIEWED", reason: "ROLE_FILLED" }, { stage: "SENT", reason: "WITHDREW" }, { stage: "SENT" },
];
const PICKED_FROM: Group[] = ["STRONG", "GOOD", "PARTIAL", "FEW"];

/** The oldest job first. Each list is sent and answered some days after its JD arrived, all of it before today. */
export async function addDemoOutcomes(jobIds: string[], officerId: string): Promise<void> {
  const placed = new Set<string>();
  for (const [index, jobId] of jobIds.entries()) {
    const chosen = (await bestStudents(jobId)).filter(({ id }) => !placed.has(id)).slice(0, SENT_PER_JOB);
    for (const { id, group } of chosen) await saveEntry(jobId, id, needsReason(group) ? { reason: "Strong project work" } : {}, officerId);

    const sentDaysAgo = (jobIds.length - index) * JOB_GAP + STAGE_GAP * STAGES.length;
    const uploadedAt = new Date(Date.now() - (sentDaysAgo + UPLOADED_BEFORE) * DAY_MS);
    await (await getDb()).collection<{ _id: string }>("jobs").updateOne({ _id: jobId }, { $set: { createdAt: uploadedAt } });
    // Every job starts at another place, so that the companies don't all answer the same.
    const answers = chosen.map(({ id }, place) => ({ id, ...ANSWERS[(place + index * 5) % ANSWERS.length] }));
    for (const stage of STAGES) {
      const studentIds = answers.filter((answer) => stageRank(answer.stage) >= stageRank(stage)).map(({ id }) => id);
      const on = campusDay(new Date(Date.now() - (sentDaysAgo - stageRank(stage) * STAGE_GAP) * DAY_MS));
      if (studentIds.length > 0) await recordOutcomes(jobId, { studentIds, stage, on, isCorrection: false }, officerId);
    }
    for (const { id, reason } of answers) if (reason) await recordOutcomes(jobId, { studentIds: [id], reason, isCorrection: false }, officerId);
    for (const { id, stage } of answers) if (stage === "ACCEPTED") placed.add(id);
  }
}

async function bestStudents(jobId: string): Promise<{ id: string; group: Group }[]> {
  const run = await runRepository.findShown(jobId);
  if (!run) return [];
  const groups = await Promise.all(PICKED_FROM.map(async (group) => (await runResultRepository.listGroup(run._id, group)).map((id) => ({ id, group }))));
  return groups.flat();
}
