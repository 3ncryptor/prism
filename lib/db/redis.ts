import IORedis from "ioredis";
import { getRedisUrl } from "@/lib/config/env";

let cachedConnection: IORedis | null = null;

/** Used only for rate limits, until feature 1.4 moves them to MongoDB. */
export function getRedisConnection(): IORedis {
  if (cachedConnection) return cachedConnection;
  cachedConnection = new IORedis(getRedisUrl(), { maxRetriesPerRequest: null });
  return cachedConnection;
}

/** Test-only escape hatch to force a fresh connection against a different URL. */
export function resetRedisConnectionForTests(): void {
  cachedConnection = null;
}

/** Closes the shared connection, so a script or test can exit. */
export async function closeRedisConnection(): Promise<void> {
  if (cachedConnection) {
    await cachedConnection.quit();
    cachedConnection = null;
  }
}
