import { refreshSessionToken } from "@/lib/auth/sessionCheck";
import type { User } from "@/lib/schemas/user";

const token = { sub: "user-1", role: "STUDENT" as const, sessionVersion: 2 };

function usersWith(user: Partial<User> | null) {
  return { findById: jest.fn().mockResolvedValue(user) };
}

describe("refreshSessionToken", () => {
  it("keeps a session made with the current version", async () => {
    const users = usersWith({ role: "STUDENT", sessionVersion: 2 });
    expect(await refreshSessionToken(token, users)).toEqual(token);
    expect(users.findById).toHaveBeenCalledWith("user-1");
  });

  it("ends a session made before the password changed", async () => {
    expect(await refreshSessionToken(token, usersWith({ role: "STUDENT", sessionVersion: 3 }))).toBeNull();
  });

  it("ends the session of a deleted user", async () => {
    expect(await refreshSessionToken(token, usersWith(null))).toBeNull();
  });

  it("ends sessions that were made before versions existed", async () => {
    const old = { sub: "user-1", role: "STUDENT" as const };
    expect(await refreshSessionToken(old, usersWith({ role: "STUDENT", sessionVersion: 0 }))).toBeNull();
    expect(await refreshSessionToken({ ...token, sub: undefined }, usersWith(null))).toBeNull();
  });

  it("uses the role in the database, not the one in the cookie", async () => {
    const result = await refreshSessionToken({ ...token, role: "ADMIN" }, usersWith({ role: "STUDENT", sessionVersion: 2 }));
    expect(result?.role).toBe("STUDENT");
  });
});
