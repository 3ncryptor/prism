export interface SlidingWindowConfig {
  limit: number;
  windowSeconds: number;
}

export interface SlidingWindowResult {
  allowed: boolean;
  retryAfterSeconds: number;
  /** Surviving timestamps after this call, to keep for the next one. */
  nextTimestamps: number[];
}

/**
 * Sliding window as a pure function. `RateLimitRepository.addHit` applies the
 * same rules inside MongoDB; this is the version that can be tested without one.
 *
 * A fixed window can let through twice its limit around the moment it resets,
 * which is too loose for sign-in and emails. Rejected calls are not counted,
 * so the list never grows past `limit`.
 */
export function computeSlidingWindow(
  timestampsSeconds: number[],
  config: SlidingWindowConfig,
  nowSeconds: number,
): SlidingWindowResult {
  const cutoff = nowSeconds - config.windowSeconds;
  const surviving = timestampsSeconds.filter((t) => t > cutoff).sort((a, b) => a - b);

  if (surviving.length < config.limit) {
    return { allowed: true, retryAfterSeconds: 0, nextTimestamps: [...surviving, nowSeconds] };
  }

  const oldest = surviving[0];
  const retryAfterSeconds = Math.max(1, Math.ceil(oldest + config.windowSeconds - nowSeconds));
  return { allowed: false, retryAfterSeconds, nextTimestamps: surviving };
}
