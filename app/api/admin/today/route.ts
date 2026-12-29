import { officerRoute } from "@/lib/http/apiRoute";
import { ok } from "@/lib/http/result";
import { getToday } from "@/lib/services/todayService";

/** Looking at a job can start its waiting work again. */
export const maxDuration = 300;

/** What needs the officer now, and how the placements go. */
export const GET = officerRoute(async () => ok(await getToday()));
