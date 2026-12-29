import { goalRepository } from "@/lib/db/repositories/goalRepository";
import type { Goals } from "@/lib/schemas/goals";
import { recordAudit } from "@/lib/services/auditService";

export const getGoals = (): Promise<Goals> => goalRepository.get();

export async function saveGoals(goals: Goals, officerId: string): Promise<Goals> {
  await goalRepository.save(goals, officerId);
  await recordAudit({ action: "GOALS_CHANGED", actorId: officerId, targetId: null });
  return goals;
}
