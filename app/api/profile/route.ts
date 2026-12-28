import { studentRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { profileInputSchema } from "@/lib/schemas/profile";
import { getProfile, saveProfile } from "@/lib/services/profileService";

export const GET = studentRoute(async ({ user }) => ok({ profile: await getProfile(user.id) }));

export const PUT = studentRoute(async ({ request, user }) => {
  const input = await readJson(request, profileInputSchema);
  return ok({ profile: await saveProfile(user.id, input) });
});
