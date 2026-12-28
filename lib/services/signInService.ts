import { z } from "zod";
import { verifyCredentials, type AuthenticatedUser } from "@/lib/auth/credentials";
import { userRepository } from "@/lib/db/repositories/userRepository";
import { recordAudit } from "@/lib/services/auditService";
import { reserveSignInAttempt } from "@/lib/services/rateLimitService";

/** Types matter here: Auth.js also accepts JSON, where an "email" could be a database query object. */
const inputSchema = z.object({
  email: z.string().min(1).max(254),
  password: z.string().min(1).max(1_000),
});

export interface SignInDeps {
  verify: (email: string, password: string) => Promise<AuthenticatedUser | null>;
  /** Counts the attempt, or throws. The returned function takes it back out of the count. */
  reserveAttempt: (email: string, address: string) => Promise<() => Promise<void>>;
  findUserId: (email: string) => Promise<string | null>;
  audit: typeof recordAudit;
}

const defaultDeps: SignInDeps = {
  verify: (email, password) => verifyCredentials(email, password, userRepository),
  reserveAttempt: reserveSignInAttempt,
  findUserId: async (email) => (await userRepository.findByEmail(email))?._id ?? null,
  audit: recordAudit,
};

/**
 * Null means a wrong email or password. The attempt is counted before the
 * password is checked, so guesses sent at the same time can't pass the limit.
 */
export async function attemptSignIn(
  input: { email: unknown; password: unknown; address: string },
  deps: SignInDeps = defaultDeps,
): Promise<AuthenticatedUser | null> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return null;
  const { email, password } = parsed.data;

  const releaseAttempt = await deps.reserveAttempt(email, input.address);
  let user: AuthenticatedUser | null;
  try {
    user = await deps.verify(email, password);
  } catch (error) {
    await releaseAttempt();
    throw error;
  }

  if (!user) {
    await deps.audit({ action: "SIGN_IN_FAILED", actorId: null, targetId: await deps.findUserId(email) });
    return null;
  }
  await releaseAttempt();
  return user;
}
