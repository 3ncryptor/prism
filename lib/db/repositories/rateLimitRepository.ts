import { randomUUID } from "node:crypto";
import { MongoServerError, type Collection, type Document } from "mongodb";
import { getDb } from "@/lib/db/client";

const DUPLICATE_KEY = 11000;

/** The limit's key is the `_id`, so there is one record per key even before `ensureIndexes` has run. */
export interface RateLimitDocument {
  _id: string;
  /** Sliding window: one entry per admitted call, oldest first. */
  hits?: { id: string; at: Date }[];
  /** Token bucket: tokens left, and whether the last call got one. */
  tokens?: number;
  allowed?: boolean;
  createdAt: Date;
  /** Time of the last call, admitted or not. */
  updatedAt: Date;
  /** MongoDB deletes the record after this time (indexes.ts). */
  expiresAt: Date;
}

export type SlidingWindowHit = { allowed: true; hitId: string } | { allowed: false; hits: Date[]; now: Date };

/**
 * Each method decides and records in one update on one record, which MongoDB
 * runs atomically. Reading first and writing after would let calls that
 * arrive together all pass. Times come from the database (`$$NOW`), so
 * servers with different clocks agree.
 */
export class RateLimitRepository {
  constructor(private readonly getCollection: () => Promise<Collection<RateLimitDocument>>) {}

  /** Same rules as `computeSlidingWindow`. */
  async addHit(key: string, limit: number, windowSeconds: number): Promise<SlidingWindowHit> {
    const hitId = randomUUID();
    const windowMs = windowSeconds * 1000;
    const recent = {
      $filter: {
        input: { $ifNull: ["$hits", []] },
        cond: { $gt: ["$$this.at", { $subtract: ["$$NOW", windowMs] }] },
      },
    };
    const hasRoom = { $lt: [{ $size: "$hits" }, limit] };

    const doc = await this.update(key, [
      { $set: { hits: recent, createdAt: { $ifNull: ["$createdAt", "$$NOW"] }, updatedAt: "$$NOW" } },
      {
        $set: {
          hits: { $cond: [hasRoom, { $concatArrays: ["$hits", [{ id: hitId, at: "$$NOW" }]] }, "$hits"] },
          expiresAt: { $cond: [hasRoom, { $add: ["$$NOW", windowMs] }, "$expiresAt"] },
        },
      },
    ]);

    const hits = doc.hits ?? [];
    if (hits.some((hit) => hit.id === hitId)) return { allowed: true, hitId };
    return { allowed: false, hits: hits.map((hit) => hit.at), now: doc.updatedAt };
  }

  /** How many calls count now, without adding one. */
  async countHits(key: string, windowSeconds: number): Promise<number> {
    const doc = await (await this.getCollection()).findOne({ _id: key });
    const since = Date.now() - windowSeconds * 1000;
    return (doc?.hits ?? []).filter(({ at }) => at.getTime() > since).length;
  }

  async removeHit(key: string, hitId: string): Promise<void> {
    const collection = await this.getCollection();
    await collection.updateOne({ _id: key }, { $pull: { hits: { id: hitId } } });
  }

  /** Same rules as `computeTokenBucket`. */
  async takeToken(key: string, capacity: number, refillRatePerSecond: number): Promise<{ allowed: boolean; tokens: number }> {
    const elapsedMs = { $max: [0, { $subtract: ["$$NOW", { $ifNull: ["$updatedAt", "$$NOW"] }] }] };
    const refilled = {
      $min: [
        capacity,
        { $add: [{ $ifNull: ["$tokens", capacity] }, { $multiply: [elapsedMs, refillRatePerSecond / 1000] }] },
      ],
    };
    // Kept for twice the time a full refill takes. By then a new record would behave the same.
    const keepMs = Math.ceil((capacity / refillRatePerSecond) * 2) * 1000;

    const doc = await this.update(key, [
      { $set: { tokens: refilled } },
      { $set: { allowed: { $gte: ["$tokens", 1] } } },
      {
        $set: {
          tokens: { $cond: ["$allowed", { $subtract: ["$tokens", 1] }, "$tokens"] },
          createdAt: { $ifNull: ["$createdAt", "$$NOW"] },
          updatedAt: "$$NOW",
          expiresAt: { $add: ["$$NOW", keepMs] },
        },
      },
    ]);
    return { allowed: doc.allowed === true, tokens: doc.tokens ?? 0 };
  }

  private async update(key: string, pipeline: Document[]): Promise<RateLimitDocument> {
    const collection = await this.getCollection();
    const run = () => collection.findOneAndUpdate({ _id: key }, pipeline, { upsert: true, returnDocument: "after" });

    // Two first calls can both try to create the record. The loser runs again and finds it.
    const doc = await run().catch((error: unknown) => {
      if (error instanceof MongoServerError && error.code === DUPLICATE_KEY) return run();
      throw error;
    });
    if (!doc) throw new Error("The rate limit update returned no record");
    return doc;
  }
}

async function defaultCollection(): Promise<Collection<RateLimitDocument>> {
  const db = await getDb();
  return db.collection<RateLimitDocument>("rateLimits");
}

export const rateLimitRepository = new RateLimitRepository(defaultCollection);
