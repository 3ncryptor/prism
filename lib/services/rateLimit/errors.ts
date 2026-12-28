import { ApiError } from "@/lib/http/errors";

function waitingTime(seconds: number): string {
  if (seconds <= 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;
  return `${Math.ceil(seconds / 60)} minutes`;
}

export class RateLimitExceededError extends ApiError {
  constructor(public readonly retryAfterSeconds: number) {
    super("RATE_LIMITED", `Too many attempts. Try again in ${waitingTime(retryAfterSeconds)}.`);
    this.name = "RateLimitExceededError";
  }
}
