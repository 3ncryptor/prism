import bcrypt from "bcryptjs";
import { hashPassword, MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
import { userRepository, type UserRepository } from "@/lib/db/repositories/userRepository";
import { assistantThreadRepository } from "@/lib/db/repositories/assistantThreadRepository";
import { jobQueueRepository } from "@/lib/db/repositories/jobQueueRepository";
import { announcementRepository } from "@/lib/db/repositories/announcementRepository";
import { placementRepository } from "@/lib/db/repositories/placementRepository";
import { runRepository } from "@/lib/db/repositories/runRepository";
import { savedViewRepository } from "@/lib/db/repositories/savedViewRepository";
import { settlementRepository } from "@/lib/db/repositories/settlementRepository";
import { shortlistRepository } from "@/lib/db/repositories/shortlistRepository";
import { ApiError } from "@/lib/http/errors";
import type { User } from "@/lib/schemas/user";
import { recordAudit } from "@/lib/services/auditService";
import { reservePasswordCheck } from "@/lib/services/rateLimitService";
import { deleteAllResumes } from "@/lib/services/resumeService";

export class UserNotFoundError extends ApiError {
  constructor() {
    super("NOT_FOUND", "This account no longer exists.");
    this.name = "UserNotFoundError";
  }
}

export class IncorrectPasswordError extends ApiError {
  constructor() {
    const message = "That isn't your current password.";
    super("INVALID", message, { currentPassword: message });
    this.name = "IncorrectPasswordError";
  }
}

export class PasswordTooShortError extends ApiError {
  constructor() {
    const message = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
    super("INVALID", message, { newPassword: message });
    this.name = "PasswordTooShortError";
  }
}

/** Both roles. Lists what may leave the server, so a new private field on User stays private. */
export type Account = Pick<User, "name" | "email" | "role">;

type Users = Pick<UserRepository, "findById" | "rename" | "updatePassword" | "countOfficers" | "remove">;

interface Deps {
  users: Users;
  audit: typeof recordAudit;
  deleteAllResumes: typeof deleteAllResumes;
  deleteResults: (studentId: string) => Promise<void>;
  deleteViews: (officerId: string) => Promise<void>;
  /** Of an officer, or the answers about a student. */
  deleteThreads: (user: Pick<User, "_id" | "role">) => Promise<void>;
}

const defaultDeps: Deps = {
  users: userRepository,
  audit: recordAudit,
  deleteAllResumes,
  deleteResults: async (studentId) => {
    await jobQueueRepository.removeUpdates(studentId);
    await runRepository.removeStudent(studentId);
    await settlementRepository.removeStudent(studentId);
    // After the results: without one, no officer can add the student again.
    await shortlistRepository.removeStudent(studentId);
    await placementRepository.remove(studentId);
    await announcementRepository.removeStudent(studentId);
  },
  deleteViews: (officerId) => savedViewRepository.removeOfficer(officerId),
  deleteThreads: ({ _id, role }) =>
    role === "ADMIN" ? assistantThreadRepository.removeOfOfficer(_id) : assistantThreadRepository.removeOfStudent(_id),
};

const toAccount = ({ name, email, role }: User): Account => ({ name, email, role });

export async function getAccount(userId: string, { users }: Pick<Deps, "users"> = defaultDeps): Promise<Account> {
  const user = await users.findById(userId);
  if (!user) throw new UserNotFoundError();
  return toAccount(user);
}

export async function renameAccount(userId: string, name: string, { users }: Pick<Deps, "users"> = defaultDeps): Promise<Account> {
  const user = await users.rename(userId, name);
  if (!user) throw new UserNotFoundError();
  return toAccount(user);
}

async function checkPassword(userId: string, password: string, users: Users): Promise<User> {
  const user = await users.findById(userId);
  if (!user) throw new UserNotFoundError();
  if (!(await bcrypt.compare(password, user.passwordHash))) throw new IncorrectPasswordError();
  return user;
}

/** Runs something that asks for the password again. Only a wrong password uses up one of the tries. */
export async function withPasswordCheck(userId: string, work: () => Promise<void>): Promise<void> {
  const release = await reservePasswordCheck(userId);
  try {
    await work();
  } catch (error) {
    if (!(error instanceof IncorrectPasswordError)) await release();
    throw error;
  }
  await release();
}

/** Ends every open session of the user, including this one. */
export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  { users, audit }: Pick<Deps, "users" | "audit"> = defaultDeps,
): Promise<void> {
  if (newPassword.length < MIN_PASSWORD_LENGTH) throw new PasswordTooShortError();
  await checkPassword(userId, currentPassword, users);
  await users.updatePassword(userId, await hashPassword(newPassword));
  await audit({ action: "PASSWORD_CHANGED", actorId: userId, targetId: userId });
}

/** For good. A student's resumes go first: if that fails, they can sign in and try again. */
export async function deleteAccount(userId: string, currentPassword: string, deps: Deps = defaultDeps): Promise<void> {
  const { users, audit } = deps;
  const user = await checkPassword(userId, currentPassword, users);
  if (user.role === "ADMIN" && (await users.countOfficers()) <= 1) {
    throw new ApiError("CONFLICT", "You are the only officer. Add another one first, or nobody can run Prism.");
  }
  if (user.role === "ADMIN") await deps.deleteViews(userId);
  if (user.role === "STUDENT") {
    await deps.deleteAllResumes(userId);
    await deps.deleteResults(userId);
  }
  await users.remove(userId);
  // Last, because an answer is only kept while everyone in it has an account.
  await deps.deleteThreads(user);
  await audit({ action: "ACCOUNT_DELETED", actorId: userId, targetId: userId });
}
