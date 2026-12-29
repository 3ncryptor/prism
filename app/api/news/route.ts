import { studentRoute } from "@/lib/http/apiRoute";
import { ok } from "@/lib/http/result";
import { listNews, markNewsSeen } from "@/lib/services/newsService";

export const GET = studentRoute(async ({ user }) => ok({ news: await listNews(user.id) }));

/** The student opened the list, so nothing in it is new any more. */
export const POST = studentRoute(async ({ user }) => {
  await markNewsSeen(user.id);
  return ok({});
});
