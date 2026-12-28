import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { newSkillSchema, skillAliasesSchema, skillNameSchema } from "@/lib/schemas/skill";
import { addSkill, listSkillRows, removeSkill, saveAliases } from "@/lib/services/skillService";

// Each change starts a job, which works after the response is sent.
export const maxDuration = 300;

export const GET = officerRoute(async () => ok({ skills: await listSkillRows() }));

export const POST = officerRoute(async ({ request, user }) => {
  const input = await readJson(request, newSkillSchema);
  return ok(await addSkill(input, user.id), 201);
});

/** The name is in the body, because a name such as "ci/cd" does not fit in an address. */
export const PATCH = officerRoute(async ({ request, user }) => {
  const { name, aliases } = await readJson(request, skillAliasesSchema);
  await saveAliases(name, aliases, user.id);
  return ok({ name });
});

export const DELETE = officerRoute(async ({ request, user }) => {
  const { name } = await readJson(request, skillNameSchema);
  await removeSkill(name, user.id);
  return ok({ name });
});
