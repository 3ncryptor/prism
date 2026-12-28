import { NextResponse } from "next/server";
import { getDb } from "@/lib/db/client";
import { getRedisConnection } from "@/lib/db/redis";
import { getAiHealth } from "@/lib/ai-client/client";
import { logger } from "@/lib/logger";

/**
 * Liveness/readiness probe for load balancers and container orchestrators.
 * Deliberately unauthenticated (a health check that requires a session
 * isn't checkable by infrastructure) and reveals only up/down status, no
 * connection strings or internal detail.
 *
 * The AI service being down doesn't make the app unhealthy: screens and
 * exports use saved results (buildPlan.md section 5.5).
 */
export async function GET() {
  const [mongoResult, redisResult, aiResult] = await Promise.allSettled([
    getDb().then((db) => db.command({ ping: 1 })),
    getRedisConnection().ping(),
    getAiHealth(),
  ]);

  const mongoOk = mongoResult.status === "fulfilled";
  const redisOk = redisResult.status === "fulfilled";

  if (!mongoOk) logger.error({ err: mongoResult.reason }, "Health check: MongoDB ping failed");
  if (!redisOk) logger.error({ err: redisResult.reason }, "Health check: Redis ping failed");

  if (aiResult.status === "rejected") logger.error({ err: aiResult.reason }, "Health check: AI service call failed");
  const ai = aiResult.status === "fulfilled" ? aiResult.value.status : "down";

  const healthy = mongoOk && redisOk;
  return NextResponse.json(
    { status: healthy ? "ok" : "degraded", mongo: mongoOk ? "ok" : "down", redis: redisOk ? "ok" : "down", ai },
    { status: healthy ? 200 : 503 },
  );
}
