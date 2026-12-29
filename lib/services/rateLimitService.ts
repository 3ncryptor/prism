import { createHash } from "node:crypto";
import { checkSlidingWindowLog, reserveSlidingWindowSlot, type SlidingWindowRule } from "@/lib/services/rateLimit/slidingWindowLog";
import { checkTokenBucket } from "@/lib/services/rateLimit/tokenBucket";

import { rateLimitRepository } from "@/lib/db/repositories/rateLimitRepository";
import { campusTime } from "@/lib/format/campusTime";
import { RateLimitExceededError } from "@/lib/services/rateLimit/errors";

export { RateLimitExceededError };

/** Starting values from buildPlan.md section 24.4. */
const MINUTE = 60;
const HOUR = 60 * MINUTE;
const SIGN_IN_WINDOW = 15 * MINUTE;
const EMAIL_LIMIT = 3;
/** An address can be a whole campus, and a class may sign up within one hour. */
const EMAIL_ACTIONS_PER_ADDRESS = 100;
const ROUTE_LIMIT = 60;
const DAY = 24 * HOUR;
const UPLOADS_PER_DAY = 9;
const QUESTIONS_PER_DAY = 20;
const REVIEWS_PER_DAY = 9;

type EmailAction = "signup" | "forgot-password" | "resend-verification" | "invite-officer";

/** Hashed so the collection holds no emails or addresses, and a very long input can't make a long key. */
function limitKey(name: string, ...identity: string[]): string {
  const hash = createHash("sha256")
    .update(JSON.stringify(identity.map((part) => part.toLowerCase())))
    .digest("hex");
  return `${name}:${hash}`;
}

/**
 * Counts one sign-in attempt, or throws. The returned function takes it back
 * out, so only failures stay in the count.
 *
 * The first rule is the plan's: 5 failures per account and address. The other
 * two stop guessing that is spread over many addresses, or over many accounts.
 * They are looser, so a stranger can't easily lock someone out, and one shared
 * campus address doesn't block everyone.
 */
export async function reserveSignInAttempt(email: string, address: string): Promise<() => Promise<void>> {
  const rules: SlidingWindowRule[] = [
    { key: limitKey("sign-in", email, address), limit: 5, windowSeconds: SIGN_IN_WINDOW },
    { key: limitKey("sign-in-account", email), limit: 20, windowSeconds: SIGN_IN_WINDOW },
    { key: limitKey("sign-in-address", address), limit: 50, windowSeconds: SIGN_IN_WINDOW },
  ];

  const releases: (() => Promise<void>)[] = [];
  const releaseAll = async () => {
    await Promise.all(releases.map((release) => release()));
  };
  try {
    for (const rule of rules) releases.push(await reserveSlidingWindowSlot(rule));
  } catch (error) {
    await releaseAll();
    throw error;
  }
  return releaseAll;
}

/** Same idea for the "current password" check of someone who is signed in. */
export function reservePasswordCheck(userId: string): Promise<() => Promise<void>> {
  return reserveSlidingWindowSlot({ key: limitKey("password-check", userId), limit: 5, windowSeconds: SIGN_IN_WINDOW });
}

function emailActionRule(action: EmailAction, by: "address" | "email", value: string): SlidingWindowRule {
  const limit = by === "email" ? EMAIL_LIMIT : EMAIL_ACTIONS_PER_ADDRESS;
  return { key: limitKey(`${action}-${by}`, value), limit, windowSeconds: HOUR };
}

/** Counted per email too, so nobody can flood one inbox. */
async function checkEmailSendLimit(action: EmailAction, email: string, address: string): Promise<void> {
  await checkSlidingWindowLog(emailActionRule(action, "address", address));
  await checkSlidingWindowLog(emailActionRule(action, "email", email));
}

export async function checkSignupLimit(email: string, address: string): Promise<void> {
  await checkEmailSendLimit("signup", email, address);
}

export async function checkForgotPasswordLimit(email: string, address: string): Promise<void> {
  await checkEmailSendLimit("forgot-password", email, address);
}

export async function checkResendVerificationLimit(email: string, address: string): Promise<void> {
  await checkEmailSendLimit("resend-verification", email, address);
}

export async function checkInviteLimit(email: string, address: string): Promise<void> {
  await checkEmailSendLimit("invite-officer", email, address);
}

/** Counts one resume upload, or throws. The returned function takes it back out when nothing was saved. */
export function reserveUpload(studentId: string): Promise<() => Promise<void>> {
  return reserveSlidingWindowSlot({ key: limitKey("resume-upload", studentId), limit: UPLOADS_PER_DAY, windowSeconds: DAY });
}

/** Counts one request for a resume review, or throws. */
export async function checkReviewLimit(studentId: string): Promise<void> {
  await checkSlidingWindowLog({ key: limitKey("resume-review", studentId), limit: REVIEWS_PER_DAY, windowSeconds: DAY });
}

const questionRule = (officerId: string): SlidingWindowRule => ({
  key: limitKey("assistant", officerId),
  limit: QUESTIONS_PER_DAY,
  windowSeconds: DAY,
});

/** Counts one question to the assistant, or throws. The returned function takes it back out when it got no answer. */
export async function reserveQuestion(officerId: string): Promise<() => Promise<void>> {
  try {
    return await reserveSlidingWindowSlot(questionRule(officerId));
  } catch (error) {
    if (!(error instanceof RateLimitExceededError)) throw error;
    const seconds = error.retryAfterSeconds;
    const again = campusTime(new Date(Date.now() + seconds * 1000));
    throw new RateLimitExceededError(seconds, `You have asked ${QUESTIONS_PER_DAY} questions in 24 hours. You can ask again at ${again}.`);
  }
}

export async function countQuestionsLeft(officerId: string): Promise<number> {
  const { key, limit, windowSeconds } = questionRule(officerId);
  return Math.max(0, limit - (await rateLimitRepository.countHits(key, windowSeconds)));
}

/** Every signed-in API route: 60 a minute per user. */
export async function checkUserRouteLimit(userId: string): Promise<void> {
  await checkSlidingWindowLog({ key: limitKey("route-user", userId), limit: ROUTE_LIMIT, windowSeconds: MINUTE });
}

/** Every public API route. An address can be a whole campus, so a burst is fine and the average is limited. */
export async function checkPublicRouteLimit(address: string): Promise<void> {
  await checkTokenBucket({
    key: limitKey("route-public", address),
    capacity: ROUTE_LIMIT,
    refillRatePerSecond: ROUTE_LIMIT / MINUTE,
  });
}
