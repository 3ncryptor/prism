export interface TokenBucketState {
  tokens: number;
  lastRefillSeconds: number;
}

export interface TokenBucketConfig {
  /** Max requests allowed in a single burst. */
  capacity: number;
  /** Sustained throughput once the burst is spent. */
  refillRatePerSecond: number;
}

export interface TokenBucketResult {
  allowed: boolean;
  retryAfterSeconds: number;
  nextState: TokenBucketState;
}

/**
 * Token bucket as a pure function. `RateLimitRepository.takeToken` applies the
 * same rules inside MongoDB; this is the version that can be tested without one.
 *
 * It allows a burst of up to `capacity`, then a steady `refillRatePerSecond`.
 * That suits addresses shared by many people, such as a campus network.
 */
export function computeTokenBucket(
  state: TokenBucketState | null,
  config: TokenBucketConfig,
  nowSeconds: number,
): TokenBucketResult {
  const current = state ?? { tokens: config.capacity, lastRefillSeconds: nowSeconds };
  const elapsed = Math.max(0, nowSeconds - current.lastRefillSeconds);
  const refilled = Math.min(config.capacity, current.tokens + elapsed * config.refillRatePerSecond);

  if (refilled >= 1) {
    return {
      allowed: true,
      retryAfterSeconds: 0,
      nextState: { tokens: refilled - 1, lastRefillSeconds: nowSeconds },
    };
  }

  const retryAfterSeconds = Math.max(1, Math.ceil((1 - refilled) / config.refillRatePerSecond));
  return {
    allowed: false,
    retryAfterSeconds,
    nextState: { tokens: refilled, lastRefillSeconds: nowSeconds },
  };
}
