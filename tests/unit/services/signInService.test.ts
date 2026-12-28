import { attemptSignIn, type SignInDeps } from "@/lib/services/signInService";
import { EmailNotVerifiedError } from "@/lib/auth/credentials";
import { RateLimitExceededError } from "@/lib/services/rateLimit/errors";

const signedIn = { id: "user-1", email: "a@prism.dev", name: "A", role: "STUDENT" as const, sessionVersion: 0 };

function makeDeps() {
  const release = jest.fn().mockResolvedValue(undefined);
  const deps = {
    verify: jest.fn().mockResolvedValue(signedIn),
    reserveAttempt: jest.fn().mockResolvedValue(release),
    findUserId: jest.fn().mockResolvedValue("user-1"),
    audit: jest.fn().mockResolvedValue(undefined),
  } satisfies SignInDeps;
  return { deps, release };
}

const attempt = { email: "a@prism.dev", password: "password-1", address: "10.0.0.1" };

describe("attemptSignIn", () => {
  it("returns the user and doesn't count a success as a failure", async () => {
    const { deps, release } = makeDeps();
    expect(await attemptSignIn(attempt, deps)).toEqual(signedIn);
    expect(release).toHaveBeenCalledTimes(1);
    expect(deps.audit).not.toHaveBeenCalled();
  });

  it("keeps a failure in the count and records it by user ID", async () => {
    const { deps, release } = makeDeps();
    deps.verify.mockResolvedValue(null);
    expect(await attemptSignIn(attempt, deps)).toBeNull();
    expect(release).not.toHaveBeenCalled();
    expect(deps.audit).toHaveBeenCalledWith({ action: "SIGN_IN_FAILED", actorId: null, targetId: "user-1" });
  });

  it("never puts the typed email or password in the audit entry", async () => {
    const { deps } = makeDeps();
    deps.verify.mockResolvedValue(null);
    deps.findUserId.mockResolvedValue(null);
    await attemptSignIn(attempt, deps);
    expect(JSON.stringify(deps.audit.mock.calls)).not.toMatch(/prism\.dev|password-1/);
  });

  it("doesn't check the password once the limit is reached", async () => {
    const { deps } = makeDeps();
    deps.reserveAttempt.mockRejectedValue(new RateLimitExceededError(900));
    await expect(attemptSignIn(attempt, deps)).rejects.toThrow(RateLimitExceededError);
    expect(deps.verify).not.toHaveBeenCalled();
  });

  it.each([new EmailNotVerifiedError(), new Error("database down")])("doesn't count %s as a wrong password", async (error) => {
    const { deps, release } = makeDeps();
    deps.verify.mockRejectedValue(error);
    await expect(attemptSignIn(attempt, deps)).rejects.toBe(error);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a query object as email", { ...attempt, email: { $ne: null } }],
    ["a query object as password", { ...attempt, password: { $ne: null } }],
    ["an empty email", { ...attempt, email: "" }],
    ["a missing password", { ...attempt, password: undefined }],
    ["a huge email", { ...attempt, email: "a".repeat(1_000) }],
  ])("refuses %s before touching the database", async (_name, input) => {
    const { deps } = makeDeps();
    expect(await attemptSignIn(input, deps)).toBeNull();
    expect(deps.reserveAttempt).not.toHaveBeenCalled();
    expect(deps.verify).not.toHaveBeenCalled();
  });
});
