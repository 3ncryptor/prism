import { z } from "zod";
import { accountRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { deleteAccount, getAccount, renameAccount, withPasswordCheck } from "@/lib/services/accountService";

const renameSchema = z.object({ name: z.string().trim().min(1, "Enter your name.").max(200, "Use at most 200 characters.") });
const deleteSchema = z.object({ currentPassword: z.string().min(1, "Enter your password.") });

export const GET = accountRoute(async ({ user }) => ok({ account: await getAccount(user.id) }));

export const PATCH = accountRoute(async ({ request, user }) => {
  const { name } = await readJson(request, renameSchema);
  return ok({ account: await renameAccount(user.id, name) });
});

/** Asks for the password, so an unlocked computer is not enough to delete someone's account. */
export const DELETE = accountRoute(async ({ request, user }) => {
  const { currentPassword } = await readJson(request, deleteSchema);
  await withPasswordCheck(user.id, () => deleteAccount(user.id, currentPassword));
  return ok(null);
});
