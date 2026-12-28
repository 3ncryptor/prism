import { NextResponse } from "next/server";
import { getDb } from "@/lib/db/client";
import { getAiHealth } from "@/lib/ai-client/client";
import { logger } from "@/lib/logger";

/**
 * For load balancers and monitoring, so it needs no sign-in. It says only
 * whether each part is up.
 *
 * The AI service being down doesn't make the app unhealthy: screens and
 * exports use saved results (buildPlan.md section 5.5).
 */
export async function GET() {
  const [mongoResult, aiResult] = await Promise.allSettled([
    getDb().then((db) => db.command({ ping: 1 })),
    getAiHealth(),
  ]);

  const mongoOk = mongoResult.status === "fulfilled";

  if (!mongoOk) logger.error({ err: mongoResult.reason }, "Health check: MongoDB ping failed");

  if (aiResult.status === "rejected") logger.error({ err: aiResult.reason }, "Health check: AI service call failed");
  const ai = aiResult.status === "fulfilled" ? aiResult.value.status : "down";

  return NextResponse.json(
    { status: mongoOk ? "ok" : "degraded", mongo: mongoOk ? "ok" : "down", ai },
    { status: mongoOk ? 200 : 503 },
  );
}
