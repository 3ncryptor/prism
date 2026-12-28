import { z } from "zod";
import { nullish } from "@/lib/schemas/zodHelpers";

export const userRoleSchema = z.enum(["STUDENT", "ADMIN"]);
export type UserRole = z.infer<typeof userRoleSchema>;

// contact/academic identifiers, none of
// which existed on User before — all optional, since a student may not
// have filled them in yet.
export const userSchema = z.object({
  _id: z.string(),
  email: z.email(),
  name: z.string().min(1),
  role: userRoleSchema,
  passwordHash: z.string().min(1),
  /** Goes up when the password changes, which ends every open session. */
  sessionVersion: z.number().int(),
  phone: nullish(z.string()),
  linkedinUrl: nullish(z.string()),
  githubUrl: nullish(z.string()),
  portfolioUrl: nullish(z.string()),
  rollNumber: nullish(z.string()),
  branch: nullish(z.string()),
  batchYear: nullish(z.number()),
  // null until the emailed verification
  // link is clicked. Only the self-serve signup path (signupService)
  // creates a user with this null — every other creation path (seed,
  // admin-provisioning) defaults it to "already verified" since there's
  // nothing to verify for an account nobody self-registered.
  emailVerified: nullish(z.date()),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export type User = z.infer<typeof userSchema>;
