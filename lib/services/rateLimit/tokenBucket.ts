import { rateLimitRepository, type RateLimitRepository } from "@/lib/db/repositories/rateLimitRepository";
import { RateLimitExceededError } from "@/lib/services/rateLimit/errors";

export interface TokenBucketRule {
  key: string;
  capacity: number;
  refillRatePerSecond: number;
}

export async function checkTokenBucket(
  rule: TokenBucketRule,
  limits: Pick<RateLimitRepository, "takeToken"> = rateLimitRepository,
): Promise<void> {
  const { allowed, tokens } = await limits.takeToken(rule.key, rule.capacity, rule.refillRatePerSecond);
  if (allowed) return;
  throw new RateLimitExceededError(Math.max(1, Math.ceil((1 - tokens) / rule.refillRatePerSecond)));
}
