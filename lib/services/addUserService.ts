import { z } from "zod";
import { hashPassword, MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
import { BRANCHES, type Branch } from "@/lib/config/branches";
import { EmailAlreadyRegisteredError, userRepository, type UserRepository } from "@/lib/db/repositories/userRepository";
import { profileInputSchema } from "@/lib/schemas/profile";
import type { User } from "@/lib/schemas/user";
import { recordAudit } from "@/lib/services/auditService";
import { saveProfile } from "@/lib/services/profileService";

const accountSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
  name: z.string().trim().min(1, "Enter a name"),
  password: z.string().min(MIN_PASSWORD_LENGTH, `The password needs at least ${MIN_PASSWORD_LENGTH} characters`),
});
const { cgpa, batch } = profileInputSchema.shape;
const branch = z.enum(Object.keys(BRANCHES) as [Branch, ...Branch[]], `The branch is one of ${Object.keys(BRANCHES).join(", ")}`).nullable();

export const newUserSchema = z.discriminatedUnion("role", [
  accountSchema.extend({ role: z.literal("ADMIN") }),
  accountSchema.extend({ role: z.literal("STUDENT"), cgpa, branch, batch }),
]);
export type NewUser = z.input<typeof newUserSchema>;

interface Deps {
  users: Pick<UserRepository, "findByEmail" | "create">;
  saveProfile: typeof saveProfile;
  audit: typeof recordAudit;
}

/** For `npm run user:add`. Never changes an existing account, so it can't be used to take one over. */
export async function addUser(input: NewUser, deps: Deps = { users: userRepository, saveProfile, audit: recordAudit }): Promise<User> {
  const { email, name, password, ...rest } = newUserSchema.parse(input);
  if (await deps.users.findByEmail(email)) throw new EmailAlreadyRegisteredError();

  const user = await deps.users.create({ email, name, role: rest.role, passwordHash: await hashPassword(password) });
  if (rest.role === "STUDENT") {
    const { cgpa, branch, batch } = rest;
    await deps.saveProfile(user._id, { cgpa, branch, batch, phone: null, availableForPlacement: true });
  }
  await deps.audit({ action: rest.role === "ADMIN" ? "OFFICER_CREATED" : "STUDENT_ADDED", actorId: null, targetId: user._id });
  return user;
}
