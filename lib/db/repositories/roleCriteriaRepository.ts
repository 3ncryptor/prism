import type { Collection } from "mongodb";
import type { ResumeRole } from "@/lib/config/resumeRoles";
import { getDb } from "@/lib/db/client";
import { NO_CRITERIA, roleCriteriaSchema, type RoleCriteria } from "@/lib/schemas/roleCriteria";

/** One record for each role, shared by the whole team. */
type RoleCriteriaDocument = RoleCriteria & { _id: ResumeRole; setBy: string; updatedAt: Date };

export class RoleCriteriaRepository {
  constructor(private readonly getCollection: () => Promise<Collection<RoleCriteriaDocument>>) {}

  async get(role: ResumeRole): Promise<RoleCriteria> {
    const found = await (await this.getCollection()).findOne({ _id: role });
    return found ? roleCriteriaSchema.parse(found) : NO_CRITERIA;
  }

  async save(role: ResumeRole, criteria: RoleCriteria, officerId: string): Promise<void> {
    await (await this.getCollection()).updateOne({ _id: role }, { $set: { ...criteria, setBy: officerId, updatedAt: new Date() } }, { upsert: true });
  }
}

export const roleCriteriaRepository = new RoleCriteriaRepository(async () => (await getDb()).collection<RoleCriteriaDocument>("roleCriteria"));
