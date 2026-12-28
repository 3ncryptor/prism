import { z } from "zod";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/password";

/**
 * One invitation in `officerInvites`. `tokenHash` is a SHA-256 digest: the token itself is only in
 * the emailed link. MongoDB deletes the record when it expires.
 */
export const officerInviteSchema = z.object({
  _id: z.string(),
  email: z.string(),
  tokenHash: z.string(),
  invitedBy: z.string(),
  expiresAt: z.date(),
  createdAt: z.date(),
});
export type OfficerInvite = z.infer<typeof officerInviteSchema>;

export const inviteInputSchema = z.object({ email: z.email("Enter a valid email.").max(254, "Enter a valid email.") });

export const acceptInviteSchema = z.object({
  token: z.string().min(1).max(200),
  name: z.string().trim().min(1, "Enter your name.").max(200, "Use at most 200 characters."),
  password: z.string().min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters.`).max(200, "Use at most 200 characters."),
});
export type AcceptInvite = z.infer<typeof acceptInviteSchema>;
