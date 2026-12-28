import { randomBytes } from "node:crypto";
import { hashPassword } from "@/lib/auth/password";
import type { UserRepository } from "@/lib/db/repositories/userRepository";
import type { User } from "@/lib/schemas/user";

const PASSWORD_BYTES = 18;

const SEED_USERS = [
  { email: "admin@prism.dev", name: "Admin", role: "ADMIN" as const },
  { email: "student1@prism.dev", name: "Student One", role: "STUDENT" as const },
  { email: "student2@prism.dev", name: "Student Two", role: "STUDENT" as const },
  { email: "student3@prism.dev", name: "Student Three", role: "STUDENT" as const },
];

export interface SeededAccount {
  user: User;
  /** Only returned here. The database keeps its hash. */
  password: string;
}

/** Safe to run repeatedly: accounts are matched by email, and each run gives them new passwords. */
export async function seedUsers(users: Pick<UserRepository, "upsertByEmail">): Promise<SeededAccount[]> {
  const accounts: SeededAccount[] = [];
  for (const seedUser of SEED_USERS) {
    const password = randomBytes(PASSWORD_BYTES).toString("base64url");
    const user = await users.upsertByEmail({ ...seedUser, passwordHash: await hashPassword(password) });
    accounts.push({ user, password });
  }
  return accounts;
}
