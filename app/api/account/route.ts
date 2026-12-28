import { z } from "zod";
import { userRepository } from "@/lib/db/repositories/userRepository";
import { studentRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import type { User } from "@/lib/schemas/user";
import { updateProfile, UserNotFoundError } from "@/lib/services/profileService";

/** Lists what may leave the server, so a new private field on User stays private. */
function toSafeUser(user: User): Omit<User, "passwordHash" | "sessionVersion" | "emailVerified"> {
  return {
    _id: user._id,
    email: user.email,
    name: user.name,
    role: user.role,
    phone: user.phone,
    linkedinUrl: user.linkedinUrl,
    githubUrl: user.githubUrl,
    portfolioUrl: user.portfolioUrl,
    rollNumber: user.rollNumber,
    branch: user.branch,
    batchYear: user.batchYear,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

/** An empty value clears the field. */
const text = z.string().trim().max(300).transform((value) => value || undefined).optional();

const patchSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  phone: text,
  linkedinUrl: text,
  githubUrl: text,
  portfolioUrl: text,
  rollNumber: text,
  branch: text,
  batchYear: z.coerce.number().int().optional(),
});

export const GET = studentRoute(async ({ user }) => {
  const account = await userRepository.findById(user.id);
  if (!account) throw new UserNotFoundError();
  return ok({ user: toSafeUser(account) });
});

export const PATCH = studentRoute(async ({ request, user }) => {
  const patch = await readJson(request, patchSchema);
  return ok({ user: toSafeUser(await updateProfile(user.id, patch)) });
});
