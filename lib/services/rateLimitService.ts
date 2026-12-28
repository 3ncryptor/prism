import { checkTokenBucket } from "@/lib/services/rateLimit/tokenBucket";
import { checkSlidingWindowLog } from "@/lib/services/rateLimit/slidingWindowLog";

export { RateLimitExceededError } from "@/lib/services/rateLimit/errors";

/**
 * Sign-up uses a token bucket: a few in a row are fine, then a slow steady
 * rate. Reset and verification emails use a sliding window, per email and per
 * address, so nobody can flood an inbox. Moves to MongoDB in feature 1.4.
 */

/**
 * Keyed by IP, not email — there's no
 * account yet to key by at signup time. Small capacity, slow refill:
 * generous enough for a few real students signing up from the same campus
 * NAT, tight enough to stop mass fake-account creation.
 */
export async function checkSignupLimit(ipAddress: string): Promise<void> {
  await checkTokenBucket({
    key: `ratelimit:signup:${ipAddress}`,
    capacity: 5,
    refillRatePerSecond: 1 / 600, // 1 token per 10 min → ~6/hour sustained
  });
}

/** same non-enumerating, mail-bomb-prevention shape as checkForgotPasswordLimit. */
export async function checkResendVerificationLimit(email: string, ipAddress: string): Promise<void> {
  await checkSlidingWindowLog({
    key: `ratelimit:resend-verification:email:${email.toLowerCase()}`,
    limit: 3,
    windowSeconds: 600,
  });
  await checkSlidingWindowLog({
    key: `ratelimit:resend-verification:ip:${ipAddress}`,
    limit: 20,
    windowSeconds: 3600,
  });
}

export async function checkForgotPasswordLimit(email: string, ipAddress: string): Promise<void> {
  await checkSlidingWindowLog({
    key: `ratelimit:forgot-password:email:${email.toLowerCase()}`,
    limit: 3,
    windowSeconds: 600,
  });
  await checkSlidingWindowLog({
    key: `ratelimit:forgot-password:ip:${ipAddress}`,
    limit: 20,
    windowSeconds: 3600,
  });
}
