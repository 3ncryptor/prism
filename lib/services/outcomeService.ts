import { inTransaction } from "@/lib/db/client";
import { runRepository } from "@/lib/db/repositories/runRepository";
import { runResultRepository } from "@/lib/db/repositories/runResultRepository";
import { jobRepository } from "@/lib/db/repositories/jobRepository";
import { shortlistRepository, type OutcomeFields } from "@/lib/db/repositories/shortlistRepository";
import { userRepository } from "@/lib/db/repositories/userRepository";
import { campusDay, fromCampusDay } from "@/lib/format/campusTime";
import { ApiError } from "@/lib/http/errors";
import type { Group } from "@/lib/schemas/run";
import { hasReached, STAGES, stageRank, type OutcomeInput, type ShortlistEntry, type Stage } from "@/lib/schemas/shortlist";
import { recordAudit } from "@/lib/services/auditService";
import { JobNotFoundError } from "@/lib/services/jobService";
import { matchPasted, type PastedMatch, type Person, type Unmatched } from "@/lib/services/matchPasted";
import { moveStage, type MoveProblem } from "@/lib/services/moveStage";
import { getShortlist, type ShortlistRow } from "@/lib/services/shortlistService";

export interface OutcomeAnswer {
  recorded: Person[];
  /** On the list, but this answer can't be true of them, so nothing changed. */
  skipped: (Person & { problem: MoveProblem })[];
  /** Nothing was recorded for these. */
  notMatched: Unmatched[];
}

export interface OutcomeRow extends ShortlistRow {
  /** No reason and no offer, although others of this job got further. Most likely not chosen. */
  isBehind: boolean;
}

export interface JobOutcomes {
  /** The first day someone was sent. Null before that. */
  sentAt: Date | null;
  /** Each stage includes everyone who got further. */
  stages: { stage: Stage; count: number; studentIds: string[] }[];
  rows: OutcomeRow[];
}

/** Records what the company answered, for chosen students or for the names in its reply. */
export async function recordOutcomes(jobId: string, input: OutcomeInput, officerId: string): Promise<OutcomeAnswer> {
  if (!(await jobRepository.findById(jobId))) throw new JobNotFoundError();
  const date = dateOf(input.on);
  const groups = await groupsOf(jobId);
  const people = await peopleOf(jobId);
  const { matched, notMatched } = input.pasted === undefined ? pick(input.studentIds ?? [], people) : matchPasted(input.pasted, people);

  const { recorded, skipped } = await inTransaction(async (session) => {
    const entryOf = new Map((await shortlistRepository.list(jobId, session)).map((entry) => [entry.studentId, entry]));
    const moves = matched.flatMap((person) => {
      const entry = entryOf.get(person.studentId);
      return entry ? [{ person, entry, moved: moveStage(entry, { ...input, date, isDateGiven: input.on !== undefined }) }] : [];
    });
    const good = moves.flatMap(({ person, entry, moved }) => (typeof moved === "string" ? [] : [{ person, entry, moved }]));
    const changes = good.map(({ entry, moved }) => ({ id: entry._id, fields: { ...moved, lakhs: packageOf(entry, moved.stage, input.lakhs), sentGroup: sentGroupOf(entry, moved.stage, groups) } }));
    await shortlistRepository.saveOutcomes(changes, session);
    return {
      recorded: good.map(({ person }) => person),
      skipped: moves.flatMap(({ person, moved }) => (typeof moved === "string" ? [{ ...person, problem: moved }] : [])),
    };
  });
  if (recorded.length > 0) await recordAudit({ action: "OUTCOMES_RECORDED", actorId: officerId, targetId: jobId });
  return { recorded, skipped, notMatched };
}

/** What happened to everyone on one shortlist. */
export async function getOutcomes(jobId: string): Promise<JobOutcomes> {
  if (!(await jobRepository.findById(jobId))) throw new JobNotFoundError();
  const { rows } = await getShortlist(jobId);
  const furthest = Math.max(-1, ...rows.map(({ stage }) => stageRank(stage)));
  const sent = rows.flatMap(({ stageDates }) => stageDates.SENT?.getTime() ?? []);
  return {
    sentAt: sent.length > 0 ? new Date(Math.min(...sent)) : null,
    stages: STAGES.map((stage) => {
      const studentIds = rows.filter((row) => hasReached(row, stage)).map(({ studentId }) => studentId);
      return { stage, count: studentIds.length, studentIds };
    }),
    rows: rows.map((row) => ({ ...row, isBehind: isBehind(row, furthest) })),
  };
}

/** `furthest` is the rank of the furthest stage of anyone sent for the same job. */
export const isBehind = ({ stage, stoppedBy }: Pick<ShortlistEntry, "stage" | "stoppedBy">, furthest: number): boolean =>
  stage !== null && stoppedBy === null && !hasReached({ stage }, "OFFER") && stageRank(stage) < furthest;

function dateOf(on: string | undefined): Date {
  const now = new Date();
  if (on === undefined || on === campusDay(now)) return now;
  if (on > campusDay(now)) {
    const message = "This day is still to come.";
    throw new ApiError("INVALID", message, { on: message });
  }
  return fromCampusDay(on);
}

async function peopleOf(jobId: string): Promise<Person[]> {
  const entries = await shortlistRepository.list(jobId);
  const users = await userRepository.findByIds(entries.map(({ studentId }) => studentId));
  return users.map(({ _id: studentId, name, email }) => ({ studentId, name, email }));
}

function pick(studentIds: string[], people: Person[]): PastedMatch {
  const wanted = new Set(studentIds);
  const known = new Set(people.map(({ studentId }) => studentId));
  return {
    matched: people.filter(({ studentId }) => wanted.has(studentId)),
    notMatched: [...wanted].filter((id) => !known.has(id)).map((text) => ({ text, problem: "NONE" as const, students: [] })),
  };
}

async function groupsOf(jobId: string): Promise<Map<string, Group>> {
  const run = await runRepository.findShown(jobId);
  return run ? runResultRepository.listGroups(run._id) : new Map();
}

/** Kept until someone changes it, and gone with a correction that takes the acceptance back. */
function packageOf(entry: ShortlistEntry, stage: Stage | null, given: number | null | undefined): number | null {
  if (stage !== "ACCEPTED") return null;
  return given === undefined ? entry.lakhs : given;
}

/** Fixed when the list is sent. */
function sentGroupOf(entry: ShortlistEntry, stage: Stage | null, groups: Map<string, Group>): OutcomeFields["sentGroup"] {
  if (stage === null) return null;
  return entry.stage === null ? (groups.get(entry.studentId) ?? null) : entry.sentGroup;
}
