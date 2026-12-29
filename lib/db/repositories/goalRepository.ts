import type { Collection } from "mongodb";
import { getDb } from "@/lib/db/client";
import { goalsSchema, NO_GOALS, type Goals } from "@/lib/schemas/goals";

/** One record, because the whole team shares its goals. */
const ID = "goals";
type GoalsDocument = Goals & { _id: string; setBy: string; updatedAt: Date };

export class GoalRepository {
  constructor(private readonly getCollection: () => Promise<Collection<GoalsDocument>>) {}

  async get(): Promise<Goals> {
    const found = await (await this.getCollection()).findOne({ _id: ID });
    return found ? goalsSchema.parse(found) : NO_GOALS;
  }

  async save(goals: Goals, officerId: string): Promise<void> {
    await (await this.getCollection()).updateOne({ _id: ID }, { $set: { ...goals, setBy: officerId, updatedAt: new Date() } }, { upsert: true });
  }
}

export const goalRepository = new GoalRepository(async () => (await getDb()).collection<GoalsDocument>("goals"));
