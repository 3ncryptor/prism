import { rateLimitRepository, type RateLimitRepository } from "@/lib/db/repositories/rateLimitRepository";
import { RateLimitExceededError } from "@/lib/services/rateLimit/errors";
import { computeSlidingWindow } from "@/lib/services/rateLimit/slidingWindowAlgorithm";

export interface SlidingWindowRule {
  key: string;
  limit: number;
  windowSeconds: number;
}

type Limits = Pick<RateLimitRepository, "addHit" | "removeHit">;

/**
 * Counts this call, or throws if the limit is reached. The returned function
 * takes the call back out of the count, for limits that only count failures.
 */
export async function reserveSlidingWindowSlot(
  rule: SlidingWindowRule,
  limits: Limits = rateLimitRepository,
): Promise<() => Promise<void>> {
  const result = await limits.addHit(rule.key, rule.limit, rule.windowSeconds);
  if (result.allowed) return () => limits.removeHit(rule.key, result.hitId);

  const { retryAfterSeconds } = computeSlidingWindow(
    result.hits.map((at) => at.getTime() / 1000),
    rule,
    result.now.getTime() / 1000,
  );
  throw new RateLimitExceededError(retryAfterSeconds);
}

export async function checkSlidingWindowLog(rule: SlidingWindowRule, limits: Limits = rateLimitRepository): Promise<void> {
  await reserveSlidingWindowSlot(rule, limits);
}
