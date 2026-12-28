import { z } from "zod";
import { hashPassword, MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
import {
  EmailAlreadyRegisteredError,
  userRepository,
  type UserRepository,
} from "@/lib/db/repositories/userRepository";
import type { User } from "@/lib/schemas/user";
import { recordAudit } from "@/lib/services/auditService";

const officerSchema = z.object({
  email: z.email("Enter a valid email"),
  name: z.string().trim().min(1, "Enter a name"),
  password: z.string().min(MIN_PASSWORD_LENGTH, `The password needs at least ${MIN_PASSWORD_LENGTH} characters`),
});
export type OfficerInput = z.infer<typeof officerSchema>;

interface Deps {
  users: Pick<UserRepository, "findByEmail" | "create">;
  audit: typeof recordAudit;
}

/** Never changes an existing account, so it can't be used to take one over. */
export async function createOfficer(
  input: OfficerInput,
  deps: Deps = { users: userRepository, audit: recordAudit },
): Promise<User> {
  const { email, name, password } = officerSchema.parse(input);
  if (await deps.users.findByEmail(email)) throw new EmailAlreadyRegisteredError();

  const officer = await deps.users.create({ email, name, role: "ADMIN", passwordHash: await hashPassword(password) });
  await deps.audit({ action: "OFFICER_CREATED", actorId: null, targetId: officer._id });
  return officer;
}
