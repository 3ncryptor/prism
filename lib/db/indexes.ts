import type { Db } from "mongodb";

/** Safe to run repeatedly. Each feature adds the indexes for its collections (buildPlan.md section 21). */
export async function ensureIndexes(db: Db): Promise<void> {
  await db.collection("users").createIndex({ email: 1 }, { unique: true });
  // Deletes each counter once its own expiry time has passed.
  await db.collection("rateLimits").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });

  // Used signatures. The AI service saves each one as _id, which is always unique.
  await db.collection("nonces").createIndex({ createdAt: 1 }, { expireAfterSeconds: 120 });

  const jobQueue = db.collection("jobQueue");
  await jobQueue.createIndex({ key: 1 }, { unique: true });
  await jobQueue.createIndex({ state: 1, runAfter: 1, leaseUntil: 1 });
  // At most one running job per slot. ai/prism/jobs/queue.py has two slots.
  await jobQueue.createIndex({ slot: 1 }, { unique: true, partialFilterExpression: { slot: { $type: "number" } } });

  // The AI service writes one draft per version, also when its job repeats a step.
  await db.collection("checklists").createIndex({ jobId: 1, version: 1 }, { unique: true });
}
