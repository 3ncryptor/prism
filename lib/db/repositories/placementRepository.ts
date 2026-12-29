import { randomUUID } from "node:crypto";
import type { Collection } from "mongodb";
import { getDb } from "@/lib/db/client";
import { placementSchema, type Placement } from "@/lib/schemas/placement";

export type PlacementFields = Pick<Placement, "company" | "role" | "lakhs" | "placedOn">;

/** Jobs that students found outside Prism. */
export class PlacementRepository {
  constructor(private readonly getCollection: () => Promise<Collection<Placement>>) {}

  /** Of everyone, or only of these students. */
  async list(studentIds?: string[]): Promise<Placement[]> {
    const found = await (await this.getCollection()).find(studentIds ? { studentId: { $in: studentIds } } : {}).toArray();
    return found.map((placement) => placementSchema.parse(placement));
  }

  /** A student has one. Saving again corrects it. */
  async save(studentId: string, fields: PlacementFields, officerId: string): Promise<Placement> {
    const now = new Date();
    const saved = await (await this.getCollection()).findOneAndUpdate(
      { studentId },
      { $set: { ...fields, setBy: officerId, updatedAt: now }, $setOnInsert: { _id: randomUUID(), createdAt: now } },
      { upsert: true, returnDocument: "after" },
    );
    return placementSchema.parse(saved);
  }

  /** Also for deleting an account. False when there was none. */
  async remove(studentId: string): Promise<boolean> {
    return (await (await this.getCollection()).deleteOne({ studentId })).deletedCount > 0;
  }
}

export const placementRepository = new PlacementRepository(async () => (await getDb()).collection<Placement>("placements"));
