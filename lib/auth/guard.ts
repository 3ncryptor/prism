import type { Session } from "next-auth";
import { getSession } from "@/lib/auth/session";
import { ApiError } from "@/lib/http/errors";
import type { UserRole } from "@/lib/schemas/user";

export class UnauthorizedError extends ApiError {
  constructor() {
    super("UNAUTHENTICATED", "Sign in to continue.");
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends ApiError {
  constructor() {
    super("FORBIDDEN", "Your account can't do this.");
    this.name = "ForbiddenError";
  }
}

export async function requireSignedIn(): Promise<Session> {
  const session = await getSession();
  if (!session?.user) throw new UnauthorizedError();
  return session;
}

/** Checks the role in the session, never in anything the browser sent with the request. */
export async function requireRole(role: UserRole): Promise<Session> {
  const session = await requireSignedIn();
  if (session.user.role !== role) {
    throw new ForbiddenError();
  }
  return session;
}
