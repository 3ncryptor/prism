import { randomUUID } from "node:crypto";
import { MongoServerError, type Collection } from "mongodb";
import { getDb } from "@/lib/db/client";
import { ApiError } from "@/lib/http/errors";
import { savedViewSchema, type SavedView, type SavedViewInput } from "@/lib/schemas/insights";

const DUPLICATE_KEY = 11000;

/** Every method takes the officer's ID and puts it in the query. */
export class SavedViewRepository {
  constructor(private readonly getCollection: () => Promise<Collection<SavedView>>) {}

  /** By name. */
  async list(officerId: string): Promise<SavedView[]> {
    const views = await (await this.getCollection()).find({ officerId }).sort({ name: 1 }).toArray();
    return views.map((view) => savedViewSchema.parse(view));
  }

  async create(officerId: string, input: SavedViewInput): Promise<SavedView> {
    const now = new Date();
    const view: SavedView = { _id: randomUUID(), officerId, ...input, createdAt: now, updatedAt: now };
    try {
      await (await this.getCollection()).insertOne(view);
    } catch (error) {
      if (!(error instanceof MongoServerError && error.code === DUPLICATE_KEY)) throw error;
      const message = "You already have a view with this name.";
      throw new ApiError("CONFLICT", message, { name: message });
    }
    return view;
  }

  /** False when this officer has no such view. */
  async remove(officerId: string, id: string): Promise<boolean> {
    const { deletedCount } = await (await this.getCollection()).deleteOne({ _id: id, officerId });
    return deletedCount === 1;
  }

  /** For deleting an account. */
  async removeOfficer(officerId: string): Promise<void> {
    await (await this.getCollection()).deleteMany({ officerId });
  }
}

export const savedViewRepository = new SavedViewRepository(async () => (await getDb()).collection<SavedView>("savedViews"));
