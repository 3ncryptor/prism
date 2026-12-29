import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { savedViewInputSchema } from "@/lib/schemas/insights";
import { listViews, saveView } from "@/lib/services/exploreService";

export const GET = officerRoute(async ({ user }) => ok({ views: await listViews(user.id) }));

export const POST = officerRoute(async ({ request, user }) =>
  ok({ view: await saveView(user.id, await readJson(request, savedViewInputSchema)) }, 201),
);
