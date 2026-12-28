import { z } from "zod";
import { officerRoute, publicRoute, studentRoute } from "@/lib/http/apiRoute";
import { ApiError, readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { getSession } from "@/lib/auth/session";
import { checkPublicRouteLimit, checkUserRouteLimit } from "@/lib/services/rateLimitService";
import { RateLimitExceededError } from "@/lib/services/rateLimit/errors";
import type { UserRole } from "@/lib/schemas/user";

jest.mock("../../../lib/auth/session", () => ({ getSession: jest.fn() }));
jest.mock("../../../lib/services/rateLimitService", () => ({
  checkUserRouteLimit: jest.fn(),
  checkPublicRouteLimit: jest.fn(),
}));
jest.mock("../../../lib/logger", () => ({ logger: { error: jest.fn() } }));

const session = jest.mocked(getSession);
const userLimit = jest.mocked(checkUserRouteLimit);
const publicLimit = jest.mocked(checkPublicRouteLimit);
const context = { params: Promise.resolve({}) };

function signedInAs(role: UserRole | null) {
  session.mockResolvedValue(role ? { user: { id: "user-1", role }, expires: "" } : null);
}

function request(method = "GET", init: { origin?: string; body?: string } = {}) {
  const headers = new Headers({ host: "prism.test", origin: init.origin ?? "https://prism.test" });
  return new Request("https://prism.test/api/x", { method, headers, body: init.body });
}

async function errorOf(response: Response) {
  const body = await response.json();
  return { status: response.status, ok: body.ok, code: body.error?.code };
}

beforeEach(() => jest.resetAllMocks());

describe("role check", () => {
  it.each([
    ["officerRoute", officerRoute, "STUDENT" as const],
    ["studentRoute", studentRoute, "ADMIN" as const],
  ])("%s refuses visitors and the other role, and never runs the handler", async (_name, wrap, otherRole) => {
    const handler = jest.fn();
    const route = wrap(handler);

    signedInAs(null);
    expect(await errorOf(await route(request(), context))).toEqual({ status: 401, ok: false, code: "UNAUTHENTICATED" });
    signedInAs(otherRole);
    expect(await errorOf(await route(request(), context))).toEqual({ status: 403, ok: false, code: "FORBIDDEN" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("gives the handler the signed-in user and the URL parameters", async () => {
    signedInAs("ADMIN");
    const route = officerRoute<{ id: string }>(async ({ user, params }) => ok({ user: user.id, job: params.id }));

    const response = await route(request(), { params: Promise.resolve({ id: "job-1" }) });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, data: { user: "user-1", job: "job-1" } });
    expect(userLimit).toHaveBeenCalledWith("user-1");
  });
});

describe("origin check", () => {
  it.each([
    ["officerRoute", officerRoute, "ADMIN" as const],
    ["studentRoute", studentRoute, "STUDENT" as const],
    ["publicRoute", publicRoute, null],
  ])("%s refuses a change sent from another site", async (_name, wrap, role) => {
    signedInAs(role);
    const handler = jest.fn();

    const response = await wrap(handler)(request("POST", { origin: "https://evil.test" }), context);

    expect(await errorOf(response)).toEqual({ status: 403, ok: false, code: "FORBIDDEN" });
    expect(handler).not.toHaveBeenCalled();
  });
});

describe("limits", () => {
  it("answers 429 with the waiting time when a user is over the limit", async () => {
    signedInAs("ADMIN");
    userLimit.mockRejectedValue(new RateLimitExceededError(12));

    const response = await officerRoute(jest.fn())(request(), context);

    expect(response.headers.get("retry-after")).toBe("12");
    expect(await errorOf(response)).toEqual({ status: 429, ok: false, code: "RATE_LIMITED" });
  });

  it("limits public routes by address", async () => {
    publicLimit.mockRejectedValue(new RateLimitExceededError(3));

    expect((await publicRoute(jest.fn())(request(), context)).status).toBe(429);
  });
});

describe("errors", () => {
  beforeEach(() => signedInAs("STUDENT"));

  it("sends an ApiError with its status", async () => {
    const route = studentRoute(async () => {
      throw new ApiError("NOT_FOUND", "Resume not found");
    });

    const response = await route(request(), context);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ ok: false, error: { code: "NOT_FOUND", message: "Resume not found" } });
  });

  it("names the fields that failed validation", async () => {
    const schema = z.object({ profile: z.object({ cgpa: z.number("Enter a number") }) });
    const route = studentRoute(async ({ request }) => ok(await readJson(request, schema)));

    const response = await route(request("POST", { body: '{"profile":{"cgpa":"x"}}' }), context);

    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatchObject({ code: "INVALID", fields: { "profile.cgpa": "Enter a number" } });
  });

  it("treats a broken JSON body as invalid input", async () => {
    const route = studentRoute(async ({ request }) => ok(await readJson(request, z.object({}))));

    expect(await errorOf(await route(request("POST", { body: "{" }), context))).toMatchObject({ status: 400, code: "INVALID" });
  });

  it("hides the details of an unexpected error", async () => {
    const route = studentRoute(async () => {
      throw new Error("connect mongodb://secret-host");
    });

    const response = await route(request(), context);
    const text = await response.text();

    expect(response.status).toBe(500);
    expect(text).not.toContain("secret-host");
    expect(JSON.parse(text).error.code).toBe("INTERNAL");
  });
});
