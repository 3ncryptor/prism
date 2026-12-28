import bcrypt from "bcryptjs";
import { hashPassword, MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
import { userRepository, type UserRepository } from "@/lib/db/repositories/userRepository";
import { ApiError } from "@/lib/http/errors";
import type { ProfileInput } from "@/lib/schemas/profile";
import type { FactSource, StudentFacts, User } from "@/lib/schemas/user";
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

interface Fact<T> {
  value: T;
  source: FactSource;
}

/** What eligibility uses, as the student sees it. Null means unknown. */
export interface Profile {
  name: string;
  cgpa: Fact<number> | null;
  branch: Fact<string> | null;
  batch: Fact<number> | null;
  phone: string | null;
  availableForPlacement: boolean;
}

function toProfile({ name, facts, phone, availableForPlacement }: User): Profile {
  return {
    name,
    cgpa: facts?.cgpa ?? null,
    branch: facts?.branch ?? null,
    batch: facts?.batch ?? null,
    phone: phone ?? null,
    availableForPlacement: availableForPlacement ?? true,
  };
}

type ProfileUsers = Pick<UserRepository, "findById" | "replaceFacts">;

export async function getProfile(userId: string, users: ProfileUsers = userRepository): Promise<Profile> {
  const user = await users.findById(userId);
  if (!user) throw new UserNotFoundError();
  return toProfile(user);
}

/** Refuses to change a fact that the placement cell entered. Sending it unchanged is fine. */
export async function saveProfile(userId: string, input: ProfileInput, users: ProfileUsers = userRepository): Promise<Profile> {
  const user = await users.findById(userId);
  if (!user) throw new UserNotFoundError();

  const names = ["cgpa", "branch", "batch"] as const;
  const isFixed = (name: (typeof names)[number]) => user.facts?.[name]?.source === "OFFICER";
  const refused = names.filter((name) => isFixed(name) && user.facts?.[name]?.value !== input[name]);
  if (refused.length > 0) {
    const reason = "The placement cell entered this. Ask them to change it.";
    throw new ApiError("CONFLICT", reason, Object.fromEntries(refused.map((name) => [name, reason])));
  }

  const facts: StudentFacts = Object.fromEntries(
    names
      .filter((name) => input[name] !== null)
      .map((name) => [name, isFixed(name) ? user.facts?.[name] : { value: input[name], source: "STUDENT" }]),
  );
  const { phone, availableForPlacement } = input;
  const saved = await users.replaceFacts(userId, { facts, phone, availableForPlacement });
  if (!saved) throw new UserNotFoundError();
  return toProfile(saved);
}
