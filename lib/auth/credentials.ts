import bcrypt from "bcryptjs";
import type { UserRepository } from "@/lib/db/repositories/userRepository";
import type { UserRole } from "@/lib/schemas/user";

/** Hash of a random value nobody kept, with the same cost as real ones (password.ts). */
const NO_USER_HASH = "$2b$10$Zm/R6bZ./Nl.kYOol5.ezOICuGwXsd6qNZkjCIV9gYavmPbDnJapu";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  sessionVersion: number;
}

/** Only thrown when the password was right, so it tells a stranger nothing. */
export class EmailNotVerifiedError extends Error {
  constructor() {
    super("Email not verified");
    this.name = "EmailNotVerifiedError";
  }
}

/**
 * Returns null for a wrong email and for a wrong password. An unknown email
 * still costs one password check, so both answers take about the same time.
 */
export async function verifyCredentials(
  email: string | undefined,
  password: string | undefined,
  users: Pick<UserRepository, "findByEmail">,
): Promise<AuthenticatedUser | null> {
  if (!email || !password) return null;

  const user = await users.findByEmail(email);
  const isCorrect = await bcrypt.compare(password, user?.passwordHash ?? NO_USER_HASH);
  if (!user || !isCorrect) return null;
  if (!user.emailVerified) throw new EmailNotVerifiedError();

  return { id: user._id, email: user.email, name: user.name, role: user.role, sessionVersion: user.sessionVersion };
}
