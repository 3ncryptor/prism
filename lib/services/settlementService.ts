import { runRepository } from "@/lib/db/repositories/runRepository";
import { runResultRepository, type ResultToLookAt } from "@/lib/db/repositories/runResultRepository";
import { settlementRepository, type SettlementKey } from "@/lib/db/repositories/settlementRepository";
import { ApiError } from "@/lib/http/errors";
import type { Run } from "@/lib/schemas/run";
import type { RunResult } from "@/lib/schemas/runResult";
import type { SettleInput, Settlement } from "@/lib/schemas/settlement";
import { recordAudit } from "@/lib/services/auditService";

export type SettlementView = Pick<Settlement, "decision" | "reason" | "decidedBy"> & { decidedAt: Date };

type RunKey = Pick<Run, "jobId" | "checklistVersion">;
type ResultKey = Pick<RunResult, "studentId" | "group" | "versionId">;

const toView = ({ decision, reason, decidedBy, updatedAt }: Settlement): SettlementView => ({ decision, reason, decidedBy, decidedAt: updatedAt });

const keyOf = ({ jobId, checklistVersion, studentId, versionId }: Omit<SettlementKey, "versionId"> & { versionId: string | null }) =>
  JSON.stringify([jobId, checklistVersion, studentId, versionId]);

/** What officers decided about these results, by student. Only Needs a look can be settled. */
export async function findSettled({ jobId, checklistVersion }: RunKey, results: ResultKey[]): Promise<Map<string, SettlementView>> {
  const toLookAt = results.filter(({ group }) => group === "NEEDS_LOOK");
  if (toLookAt.length === 0) return new Map();
  const found = await settlementRepository.list([{ jobId, checklistVersion }], toLookAt.map(({ studentId }) => studentId));
  const settlementOf = new Map(found.map((settlement) => [keyOf(settlement), settlement]));
  return new Map(
    toLookAt.flatMap(({ studentId, versionId }) => {
      const settlement = settlementOf.get(keyOf({ jobId, checklistVersion, studentId, versionId }));
      return settlement ? [[studentId, toView(settlement)] as const] : [];
    }),
  );
}

/** Results in Needs a look that nobody has settled, by run. */
export async function findUnsettled(runs: Pick<Run, "_id" | "jobId" | "checklistVersion">[]): Promise<Map<string, ResultToLookAt[]>> {
  const [results, settlements] = await Promise.all([
    runResultRepository.listToLookAt(runs.map(({ _id }) => _id)),
    settlementRepository.list(runs),
  ]);
  const settled = new Set(settlements.map(keyOf));
  return new Map(
    runs.map(({ _id, jobId, checklistVersion }) => [
      _id,
      results.filter(({ runId, studentId, versionId }) => runId === _id && !settled.has(keyOf({ jobId, checklistVersion, studentId, versionId }))),
    ]),
  );
}

/** Saves the officer's answer beside the result. The result itself, with its marks, stays as it is. */
export async function settleResult(runId: string, studentId: string, input: SettleInput, officerId: string): Promise<SettlementView> {
  const { key, resumeId } = await findToSettle(runId, studentId);
  if (resumeId !== input.resumeId) throw new ApiError("CONFLICT", "This student's result changed while you were looking. Load it again.");
  const saved = await settlementRepository.save(key, { decision: input.decision, reason: input.reason }, officerId);
  await recordAudit({ action: "RESULT_SETTLED", actorId: officerId, targetId: saved._id });
  return toView(saved);
}

/** Puts the student back in the queue. Doing it twice is fine. */
export async function unsettleResult(runId: string, studentId: string, officerId: string): Promise<void> {
  const { key } = await findToSettle(runId, studentId);
  const removed = await settlementRepository.remove(key);
  if (removed) await recordAudit({ action: "RESULT_UNSETTLED", actorId: officerId, targetId: removed });
}

async function findToSettle(runId: string, studentId: string): Promise<{ key: SettlementKey; resumeId: string | null }> {
  const [run, result] = await Promise.all([runRepository.findById(runId), runResultRepository.find(runId, studentId)]);
  if (!run || !result) throw new ApiError("NOT_FOUND", "This student has no result in this run.");
  if (run.status !== "DONE") throw new ApiError("CONFLICT", "Prism is still matching. Settle students when it is done.");
  const { group, versionId, resumeId } = result;
  if (group !== "NEEDS_LOOK" || !versionId) throw new ApiError("CONFLICT", "Only a student in Needs a look can be settled.");
  const { jobId, checklistVersion } = run;
  return { key: { jobId, checklistVersion, studentId, versionId }, resumeId };
}
