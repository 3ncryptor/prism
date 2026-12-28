import type { Db } from "mongodb";

/** Safe to run repeatedly. Each feature adds the indexes for its collections (buildPlan.md section 21). */
export async function ensureIndexes(db: Db): Promise<void> {
  await db.collection("users").createIndex({ email: 1 }, { unique: true });
}
