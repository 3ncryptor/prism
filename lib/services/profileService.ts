import bcrypt from "bcryptjs";
import { hashPassword, MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
import { userRepository, type UserRepository } from "@/lib/db/repositories/userRepository";
import { ApiError } from "@/lib/http/errors";
import type { User } from "@/lib/schemas/user";
import { recordAudit } from "@/lib/services/auditService";

export class UserNotFoundError extends ApiError {
  constructor() {
    super("NOT_FOUND", "User not found");
    this.name = "UserNotFoundError";
  }
}

export class IncorrectPasswordError extends ApiError {
  constructor() {
    super("INVALID", "Current password is incorrect");
    this.name = "IncorrectPasswordError";
  }
}

export class PasswordTooShortError extends ApiError {
  constructor() {
    super("INVALID", `New password must be at least ${MIN_PASSWORD_LENGTH} characters`);
    this.name = "PasswordTooShortError";
  }
}

export type ProfilePatch = Partial<
  Pick<User, "name" | "phone" | "linkedinUrl" | "githubUrl" | "portfolioUrl" | "rollNumber" | "branch" | "batchYear">
>;

type Deps = {
  users: Pick<UserRepository, "findById" | "updateProfile" | "updatePassword">;
  audit: typeof recordAudit;
};

const defaultDeps: Deps = { users: userRepository, audit: recordAudit };

export async function updateProfile(userId: string, patch: ProfilePatch, deps: Deps = defaultDeps): Promise<User> {
  const updated = await deps.users.updateProfile(userId, patch);
  if (!updated) throw new UserNotFoundError();
  return updated;
}

/** Ends every open session of the user, including this one. */
export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  deps: Deps = defaultDeps,
): Promise<void> {
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    throw new PasswordTooShortError();
  }

  const user = await deps.users.findById(userId);
  if (!user) throw new UserNotFoundError();

  const isCorrect = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!isCorrect) throw new IncorrectPasswordError();

  const newHash = await hashPassword(newPassword);
  await deps.users.updatePassword(userId, newHash);
  await deps.audit({ action: "PASSWORD_CHANGED", actorId: userId, targetId: userId });
}
