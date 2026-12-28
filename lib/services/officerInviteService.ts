import { createHash, randomBytes } from "node:crypto";
import { hashPassword } from "@/lib/auth/password";
import { getAppBaseUrl } from "@/lib/config/env";
import { officerInviteRepository, type OfficerInviteRepository } from "@/lib/db/repositories/officerInviteRepository";
import { EmailAlreadyRegisteredError, userRepository, type UserRepository } from "@/lib/db/repositories/userRepository";
import { getEmailProvider, type EmailProvider } from "@/lib/email";
import { ApiError } from "@/lib/http/errors";
import { logger } from "@/lib/logger";
import type { AcceptInvite } from "@/lib/schemas/officerInvite";
import { recordAudit } from "@/lib/services/auditService";

const TOKEN_BYTES = 32;
export const INVITE_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface OfficerList {
  officers: { id: string; name: string; email: string }[];
  /** Invited, and not joined yet. */
  invited: { id: string; email: string; expiresAt: Date }[];
}

export class InviteNotValidError extends ApiError {
  constructor() {
    super("INVALID", "This invitation was used already or has run out. Ask the officer who invited you for a new one.");
    this.name = "InviteNotValidError";
  }
}

interface Deps {
  users: Pick<UserRepository, "findByEmail" | "create">;
  invites: Pick<OfficerInviteRepository, "replace" | "take" | "remove">;
  email: Pick<EmailProvider, "sendOfficerInviteEmail">;
  appBaseUrl: string;
  audit: typeof recordAudit;
}

const defaultDeps = (): Deps => ({
  users: userRepository,
  invites: officerInviteRepository,
  email: getEmailProvider(),
  appBaseUrl: getAppBaseUrl(),
  audit: recordAudit,
});

const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");

export async function listOfficers(): Promise<OfficerList> {
  const [officers, invites] = await Promise.all([userRepository.listOfficers(), officerInviteRepository.listOpen()]);
  return {
    officers: officers.map(({ _id: id, name, email }) => ({ id, name, email })),
    invited: invites.map(({ _id: id, email, expiresAt }) => ({ id, email, expiresAt })),
  };
}

/** Emails a link. No account exists until its reader chooses a password. */
export async function inviteOfficer(email: string, officerId: string, deps: Deps = defaultDeps()): Promise<void> {
  if (await deps.users.findByEmail(email)) {
    const message = "This email already has an account, so it can't be invited.";
    throw new ApiError("CONFLICT", message, { email: message });
  }
  const token = randomBytes(TOKEN_BYTES).toString("hex");
  const expiresAt = new Date(Date.now() + INVITE_DAYS * DAY_MS);
  const invite = await deps.invites.replace({ email, tokenHash: hashToken(token), invitedBy: officerId, expiresAt });
  try {
    await deps.email.sendOfficerInviteEmail(email, `${deps.appBaseUrl}/join?token=${token}`);
  } catch (error) {
    await deps.invites.remove(invite);
    logger.error({ err: error, inviteId: invite._id }, "An invitation could not be emailed");
    throw new ApiError("INTERNAL", "The invitation could not be sent. Try again in a few minutes.");
  }
  await deps.audit({ action: "OFFICER_INVITED", actorId: officerId, targetId: invite._id });
}

/** Makes the account. The email comes from the invitation, never from the request. */
export async function acceptInvite({ token, name, password }: AcceptInvite, deps: Deps = defaultDeps()): Promise<void> {
  const passwordHash = await hashPassword(password);
  const invite = await deps.invites.take(hashToken(token));
  if (!invite) throw new InviteNotValidError();
  // Someone may have signed up as a student since. That account is never changed.
  if (await deps.users.findByEmail(invite.email)) throw new EmailAlreadyRegisteredError();
  const officer = await deps.users.create({ email: invite.email, name, role: "ADMIN", passwordHash });
  await deps.audit({ action: "OFFICER_CREATED", actorId: invite.invitedBy, targetId: officer._id });
}
