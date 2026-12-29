import crypto from "crypto";
import { hashPassword, MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
import { userRepository, type UserRepository } from "@/lib/db/repositories/userRepository";
import {
  passwordResetTokenRepository,
  type PasswordResetTokenRepository,
} from "@/lib/db/repositories/passwordResetTokenRepository";
import { getEmailProvider } from "@/lib/email";
import type { EmailProvider } from "@/lib/email/emailProvider";
import { getAppBaseUrl } from "@/lib/config/env";
import { RESET_LINK_MINUTES } from "@/lib/config/passwordReset";
import { ApiError } from "@/lib/http/errors";
import { recordAudit } from "@/lib/services/auditService";

const RESET_TOKEN_BYTES = 32;
const RESET_TOKEN_TTL_MS = RESET_LINK_MINUTES * 60 * 1000;

export class PasswordTooShortError extends ApiError {
  constructor() {
    super("INVALID", `New password must be at least ${MIN_PASSWORD_LENGTH} characters`);
    this.name = "PasswordTooShortError";
  }
}

export class InvalidOrExpiredTokenError extends ApiError {
  constructor() {
    super("INVALID", "This password reset link is invalid or has expired");
    this.name = "InvalidOrExpiredTokenError";
  }
}

type Deps = {
  users: Pick<UserRepository, "findByEmail" | "updatePassword">;
  tokens: Pick<PasswordResetTokenRepository, "create" | "findValidByTokenHash" | "markUsed">;
  email: EmailProvider;
  appBaseUrl: string;
  audit: typeof recordAudit;
};

function defaultDeps(): Deps {
  return {
    users: userRepository,
    tokens: passwordResetTokenRepository,
    email: getEmailProvider(),
    appBaseUrl: getAppBaseUrl(),
    audit: recordAudit,
  };
}

function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

/** Resolves whether or not the email has an account. Callers show one message for both. */
export async function requestPasswordReset(email: string, deps: Deps = defaultDeps()): Promise<void> {
  const user = await deps.users.findByEmail(email);
  if (!user) return;

  const rawToken = crypto.randomBytes(RESET_TOKEN_BYTES).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
  await deps.tokens.create({ userId: user._id, tokenHash, expiresAt });

  const resetUrl = `${deps.appBaseUrl}/reset-password?token=${rawToken}`;
  await deps.email.sendPasswordResetEmail(user.email, resetUrl);
}

/** Ends every open session of the user. */
export async function resetPassword(rawToken: string, newPassword: string, deps: Deps = defaultDeps()): Promise<void> {
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    throw new PasswordTooShortError();
  }

  const tokenHash = hashToken(rawToken);
  const token = await deps.tokens.findValidByTokenHash(tokenHash);
  if (!token) throw new InvalidOrExpiredTokenError();

  const newHash = await hashPassword(newPassword);
  await deps.users.updatePassword(token.userId, newHash);
  await deps.tokens.markUsed(token._id);
  await deps.audit({ action: "PASSWORD_RESET", actorId: token.userId, targetId: token.userId });
}
