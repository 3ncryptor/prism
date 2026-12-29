import { officerRoute } from "@/lib/http/apiRoute";
import { ok } from "@/lib/http/result";
import { getQuality } from "@/lib/services/qualityService";

/** Looking at a run can start its waiting work again. */
export const maxDuration = 300;

/** Whether Prism works today: limits, waiting work and problems. */
export const GET = officerRoute(async ({ user }) => ok(await getQuality(user.id)));
