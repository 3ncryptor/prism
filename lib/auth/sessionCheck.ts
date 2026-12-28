import type { UserRepository } from "@/lib/db/repositories/userRepository";
import type { UserRole } from "@/lib/schemas/user";

interface SessionToken {
  sub?: string;
  role: UserRole;
  sessionVersion?: number;
}

/**
 * A session is a signed cookie, so it can't be deleted on the server. Instead
 * it holds the user's session version, and changing the password raises that
 * number in the database. Returns null, which signs the person out, when the
 * numbers differ or the user is gone. Runs each time a session is read.
 */
export async function refreshSessionToken<T extends SessionToken>(
  token: T,
  users: Pick<UserRepository, "findById">,
): Promise<T | null> {
  if (!token.sub) return null;
  const user = await users.findById(token.sub);
  if (!user || user.sessionVersion !== token.sessionVersion) return null;
  return { ...token, role: user.role };
}
