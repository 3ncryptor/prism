import bcrypt from "bcryptjs";
import { verifyCredentials, EmailNotVerifiedError } from "@/lib/auth/credentials";
import { hashPassword } from "@/lib/auth/password";
import type { User } from "@/lib/schemas/user";

function makeUser(overrides: Partial<User> = {}): User {
  return {
    _id: "user-1",
    email: "student1@prism.dev",
    name: "Student One",
    role: "STUDENT",
    passwordHash: "",
    sessionVersion: 3,
    emailVerified: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe("verifyCredentials", () => {
  it("returns null when email or password is missing", async () => {
    const users = { findByEmail: jest.fn() };

    expect(await verifyCredentials(undefined, "password", users)).toBeNull();
    expect(await verifyCredentials("a@b.com", undefined, users)).toBeNull();
    expect(users.findByEmail).not.toHaveBeenCalled();
  });

  it("returns null when no user exists for the email", async () => {
    const users = { findByEmail: jest.fn().mockResolvedValue(null) };

    const result = await verifyCredentials("nobody@prism.dev", "anything", users);

    expect(result).toBeNull();
  });

  it("does the same password work for an unknown email, so the time taken gives nothing away", async () => {
    const compare = jest.spyOn(bcrypt, "compare");
    await verifyCredentials("nobody@prism.dev", "anything", { findByEmail: jest.fn().mockResolvedValue(null) });

    expect(compare).toHaveBeenCalledTimes(1);
    const hash = compare.mock.calls[0][1];
    expect(bcrypt.getRounds(hash)).toBe(bcrypt.getRounds(await hashPassword("x")));
    compare.mockRestore();
  });

  it("returns null when the password does not match", async () => {
    const passwordHash = await bcrypt.hash("correct-password", 10);
    const users = { findByEmail: jest.fn().mockResolvedValue(makeUser({ passwordHash })) };

    const result = await verifyCredentials("student1@prism.dev", "wrong-password", users);

    expect(result).toBeNull();
  });

  it("returns the authenticated user (mapped id/role) when credentials are correct", async () => {
    const passwordHash = await bcrypt.hash("correct-password", 10);
    const users = {
      findByEmail: jest.fn().mockResolvedValue(
        makeUser({ passwordHash, role: "ADMIN", _id: "admin-1" }),
      ),
    };

    const result = await verifyCredentials("student1@prism.dev", "correct-password", users);

    expect(result).toEqual({
      id: "admin-1",
      email: "student1@prism.dev",
      name: "Student One",
      role: "ADMIN",
      sessionVersion: 3,
    });
  });

  it("throws EmailNotVerifiedError when credentials are correct but the account isn't verified", async () => {
    const passwordHash = await bcrypt.hash("correct-password", 10);
    const users = {
      findByEmail: jest.fn().mockResolvedValue(makeUser({ passwordHash, emailVerified: undefined })),
    };

    await expect(verifyCredentials("student1@prism.dev", "correct-password", users)).rejects.toThrow(
      EmailNotVerifiedError,
    );
  });
});
