import type { ClientSession, Collection } from "mongodb";
import { getDb } from "@/lib/db/client";
import { addedSkillsSchema, type AddedSkills } from "@/lib/schemas/skill";

const RECORD_ID = "added";
const NOTHING: AddedSkills = { version: 0, skills: [], aliases: [] };

type StoredSkills = AddedSkills & { _id: string; updatedAt: Date };

/** One record holds all additions, so they are checked against each other and saved in one step. */
export class SkillRepository {
  constructor(private readonly getCollection: () => Promise<Collection<StoredSkills>>) {}

  async find(session?: ClientSession): Promise<AddedSkills> {
    const found = await (await this.getCollection()).findOne({ _id: RECORD_ID }, { session });
    return found ? addedSkillsSchema.parse(found) : NOTHING;
  }

  /** Raises the version by one. False when someone changed the list since `seen` was read. */
  async replace(seen: AddedSkills, content: Pick<AddedSkills, "skills" | "aliases">, session: ClientSession): Promise<boolean> {
    const collection = await this.getCollection();
    const next = { ...content, version: seen.version + 1, updatedAt: new Date() };
    if (seen.version === 0) {
      // A transaction makes two first changes collide, and MongoDB runs the second one again.
      const result = await collection.updateOne({ _id: RECORD_ID }, { $setOnInsert: next }, { upsert: true, session });
      return result.upsertedCount === 1;
    }
    const result = await collection.updateOne({ _id: RECORD_ID, version: seen.version }, { $set: next }, { session });
    return result.modifiedCount === 1;
  }
}

export const skillRepository = new SkillRepository(async () => (await getDb()).collection<StoredSkills>("skills"));
