import type { Db } from "mongodb";
import { hashPassword } from "@/lib/auth/password";
import { refreshSessionToken } from "@/lib/auth/sessionCheck";
import { userRepository } from "@/lib/db/repositories/userRepository";
import { requestPasswordReset, resetPassword } from "@/lib/services/passwordResetService";
import { changePassword } from "@/lib/services/accountService";
import { RateLimitExceededError } from "@/lib/services/rateLimit/errors";
import { attemptSignIn } from "@/lib/services/signInService";
import { startTestDatabase } from "../testDatabase";

const PASSWORD = "right-password";

describe("sign-in and sessions (real MongoDB via Docker)", () => {
  let db: Db;
  let stop: () => Promise<void>;

  beforeAll(async () => ({ db, stop } = await startTestDatabase()), 120_000);
  afterAll(async () => stop(), 30_000);
  beforeEach(async () => {
    for (const name of ["users", "rateLimits", "auditLogs"]) await db.collection(name).deleteMany({});
  });

  const addUser = async (email: string) =>
    userRepository.create({ email, name: "Test", role: "STUDENT", passwordHash: await hashPassword(PASSWORD) });
  const signIn = (email: string, password: string, address = "10.0.0.1") => attemptSignIn({ email, password, address });

  it("blocks the sixth attempt after 5 failures, even with the right password", async () => {
    const user = await addUser("a@prism.dev");
    for (let i = 0; i < 5; i++) expect(await signIn("a@prism.dev", "wrong")).toBeNull();

    await expect(signIn("a@prism.dev", PASSWORD)).rejects.toThrow(RateLimitExceededError);
    await expect(signIn("A@PRISM.DEV", PASSWORD)).rejects.toThrow(RateLimitExceededError);

    const entries = await db.collection("auditLogs").find({}).toArray();
    expect(entries).toHaveLength(5);
    expect(entries[0]).toMatchObject({ action: "SIGN_IN_FAILED", actorId: null, targetId: user._id });
    expect(JSON.stringify(entries)).not.toContain("prism.dev");
  });

  it("blocks an unknown email in the same way, so the limit doesn't show who has an account", async () => {
    for (let i = 0; i < 5; i++) expect(await signIn("nobody@prism.dev", "wrong")).toBeNull();
    await expect(signIn("nobody@prism.dev", "wrong")).rejects.toThrow(RateLimitExceededError);
  });

  it("lets the owner in from another address while a stranger is blocked", async () => {
    await addUser("a@prism.dev");
    for (let i = 0; i < 5; i++) await signIn("a@prism.dev", "wrong", "203.0.113.9");
    expect(await signIn("a@prism.dev", PASSWORD, "10.0.0.2")).not.toBeNull();
  });

  it("stops guesses against one account that come from many addresses", async () => {
    await addUser("a@prism.dev");
    for (let i = 0; i < 20; i++) expect(await signIn("a@prism.dev", "wrong", `203.0.113.${i}`)).toBeNull();
    await expect(signIn("a@prism.dev", "wrong", "203.0.113.200")).rejects.toThrow(RateLimitExceededError);
    // 20 password checks, each slow on purpose.
  }, 30_000);

  it("doesn't count successful sign-ins", async () => {
    await addUser("a@prism.dev");
    for (let i = 0; i < 8; i++) expect(await signIn("a@prism.dev", PASSWORD)).not.toBeNull();
  });

  it("checks at most 5 of 50 guesses sent at once", async () => {
    await addUser("a@prism.dev");
    const results = await Promise.allSettled(Array.from({ length: 50 }, () => signIn("a@prism.dev", "wrong")));
    expect(results.filter((r) => r.status === "fulfilled").length).toBeLessThanOrEqual(5);
  });

  it("stores no email or address in the counters", async () => {
    await signIn("a@prism.dev", "wrong", "203.0.113.9");
    expect(JSON.stringify(await db.collection("rateLimits").find({}).toArray())).not.toMatch(/prism\.dev|203\.0/);
  });

  it("takes about as long for an unknown email as for a wrong password", async () => {
    await addUser("a@prism.dev");
    const time = async (email: string, i: number) => {
      const start = performance.now();
      await signIn(email, "wrong", `10.1.0.${i}`);
      return performance.now() - start;
    };
    const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
    const known: number[] = [];
    const unknown: number[] = [];
    for (let i = 0; i < 9; i++) {
      known.push(await time("a@prism.dev", i));
      unknown.push(await time("nobody@prism.dev", i));
    }
    const ratio = median(known) / median(unknown);
    expect(ratio).toBeGreaterThan(0.6);
    expect(ratio).toBeLessThan(1.7);
  });

  describe("an open session", () => {
    async function openSession(email: string) {
      const user = await signIn(email, PASSWORD);
      const token = { sub: user!.id, role: user!.role, sessionVersion: user!.sessionVersion };
      expect(await refreshSessionToken(token, userRepository)).toEqual(token);
      return token;
    }

    it("ends after a password reset, and the reset link works once", async () => {
      const user = await addUser("a@prism.dev");
      const token = await openSession("a@prism.dev");

      let link = "";
      const { passwordResetTokenRepository } = await import("@/lib/db/repositories/passwordResetTokenRepository");
      await requestPasswordReset(user.email, {
        users: userRepository,
        tokens: passwordResetTokenRepository,
        email: { sendPasswordResetEmail: async (_to, url) => void (link = url), sendVerificationEmail: jest.fn(), sendOfficerInviteEmail: jest.fn() },
        appBaseUrl: "http://prism.test",
        audit: jest.fn(),
      });
      const rawToken = new URL(link).searchParams.get("token")!;
      await resetPassword(rawToken, "new-password-1");

      expect(await refreshSessionToken(token, userRepository)).toBeNull();
      expect(await signIn("a@prism.dev", PASSWORD)).toBeNull();
      expect(await signIn("a@prism.dev", "new-password-1")).not.toBeNull();
      await expect(resetPassword(rawToken, "new-password-2")).rejects.toThrow(/invalid or has expired/);
      expect(await db.collection("auditLogs").countDocuments({ action: "PASSWORD_RESET", actorId: user._id })).toBe(1);
    });

    it("ends after a password change", async () => {
      const user = await addUser("a@prism.dev");
      const token = await openSession("a@prism.dev");

      await changePassword(user._id, PASSWORD, "new-password-1");

      expect(await refreshSessionToken(token, userRepository)).toBeNull();
      expect(await db.collection("auditLogs").countDocuments({ action: "PASSWORD_CHANGED" })).toBe(1);
    });
  });

  it("refuses a second account with the same email when two sign-ups arrive together", async () => {
    const results = await Promise.allSettled([addUser("b@prism.dev"), addUser("b@prism.dev")]);
    const failed = results.filter((r) => r.status === "rejected");
    expect(failed).toHaveLength(1);
    expect(failed[0].reason).toMatchObject({ code: "CONFLICT" });
  });
});
