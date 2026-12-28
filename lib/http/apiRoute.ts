import { requireRole, requireSignedIn } from "@/lib/auth/guard";
import { ApiError, errorResponse } from "@/lib/http/errors";
import { getClientIp } from "@/lib/http/getClientIp";
import { isSameOriginChange } from "@/lib/http/origin";
import { logger } from "@/lib/logger";
import type { UserRole } from "@/lib/schemas/user";
import { RateLimitExceededError } from "@/lib/services/rateLimit/errors";
import { checkPublicRouteLimit, checkUserRouteLimit } from "@/lib/services/rateLimitService";

/**
 * Every route under app/api uses one of these wrappers, and a test checks it
 * (tests/unit/http/routesAreWrapped.test.ts).
 *
 * The wrapper checks the role. It can't know who owns a record, so a student
 * handler must put `user.id` in the database query and answer NOT_FOUND when
 * nothing matches.
 */

type Params = Record<string, string | string[]>;
type RouteHandler<P> = (request: Request, context: { params: Promise<P> }) => Promise<Response>;

interface PublicInput<P> {
  request: Request;
  params: P;
}

interface SignedInInput<P> extends PublicInput<P> {
  user: { id: string; role: UserRole };
}

function toResponse(error: unknown, request: Request): Response {
  if (error instanceof RateLimitExceededError) {
    return errorResponse(error, { "Retry-After": String(error.retryAfterSeconds) });
  }
  if (error instanceof ApiError) return errorResponse(error);

  logger.error({ err: error, method: request.method, path: new URL(request.url).pathname }, "API route failed");
  return errorResponse(new ApiError("INTERNAL", "Something went wrong. Try again."));
}

function route<P>(run: (request: Request, params: P) => Promise<Response>): RouteHandler<P> {
  return async (request, context) => {
    try {
      if (!isSameOriginChange(request)) throw new ApiError("FORBIDDEN", "This request came from another site.");
      return await run(request, await context.params);
    } catch (error) {
      return toResponse(error, request);
    }
  };
}

function signedInRoute<P>(role: UserRole | "ANY", handler: (input: SignedInInput<P>) => Promise<Response>): RouteHandler<P> {
  return route(async (request, params) => {
    const { user } = role === "ANY" ? await requireSignedIn() : await requireRole(role);
    await checkUserRouteLimit(user.id);
    return handler({ request, params, user: { id: user.id, role: user.role } });
  });
}

/** Officer only. */
export function officerRoute<P extends Params = Params>(
  handler: (input: SignedInInput<P>) => Promise<Response>,
): RouteHandler<P> {
  return signedInRoute("ADMIN", handler);
}

/** Student only. The handler must limit its queries to `user.id`. */
export function studentRoute<P extends Params = Params>(
  handler: (input: SignedInInput<P>) => Promise<Response>,
): RouteHandler<P> {
  return signedInRoute("STUDENT", handler);
}

/** Anyone signed in, for their own account. The handler must limit its queries to `user.id`. */
export function accountRoute<P extends Params = Params>(
  handler: (input: SignedInInput<P>) => Promise<Response>,
): RouteHandler<P> {
  return signedInRoute("ANY", handler);
}

/** No sign-in needed. Limited by address. */
export function publicRoute<P extends Params = Params>(
  handler: (input: PublicInput<P>) => Promise<Response>,
): RouteHandler<P> {
  return route(async (request, params) => {
    await checkPublicRouteLimit(getClientIp(request));
    return handler({ request, params });
  });
}
