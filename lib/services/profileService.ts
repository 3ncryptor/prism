import { userRepository, type UserRepository } from "@/lib/db/repositories/userRepository";
import { ApiError } from "@/lib/http/errors";
import type { ProfileInput } from "@/lib/schemas/profile";
import type { FactSource, StudentFacts, User } from "@/lib/schemas/user";
import { UserNotFoundError } from "@/lib/services/accountService";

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
