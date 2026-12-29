import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { announcementInputSchema } from "@/lib/schemas/announcement";
import { changeAnnouncement } from "@/lib/services/announcementService";

/** Shows or hides the names, or brings the list up to date. No student is told again. */
export const PATCH = officerRoute<{ id: string }>(async ({ request, params, user }) =>
  ok({ announcement: await changeAnnouncement(params.id, await readJson(request, announcementInputSchema), user.id) }),
);
