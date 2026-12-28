import bcrypt from "bcryptjs";
import {
  updateProfile,
  changePassword,
  getProfile,
  saveProfile,
  UserNotFoundError,
  IncorrectPasswordError,
  PasswordTooShortError,
} from "@/lib/services/profileService";
import type { User } from "@/lib/schemas/user";

function makeUser(overrides: Partial<User> = {}): User {
  return {
    _id: "user-1",
    email: "student1@prism.dev",
    name: "Student One",
    role: "STUDENT",
    passwordHash: "irrelevant",
    sessionVersion: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe("updateProfile", () => {
  it("throws UserNotFoundError when the repository can't find the user", async () => {
    const deps = { audit: jest.fn(), users: { findById: jest.fn(), updateProfile: jest.fn().mockResolvedValue(null), updatePassword: jest.fn() } };
    await expect(updateProfile("missing", { phone: "123" }, deps)).rejects.toThrow(UserNotFoundError);
  });

  it("passes the patch straight through and returns the updated user", async () => {
    const updated = makeUser({ phone: "+91-9876543210", branch: "Computer Science" });
    const deps = { audit: jest.fn(), users: { findById: jest.fn(), updateProfile: jest.fn().mockResolvedValue(updated), updatePassword: jest.fn() } };

    const result = await updateProfile("user-1", { phone: "+91-9876543210", branch: "Computer Science" }, deps);

    expect(deps.users.updateProfile).toHaveBeenCalledWith("user-1", { phone: "+91-9876543210", branch: "Computer Science" });
    expect(result).toEqual(updated);
  });
});

describe("changePassword", () => {
  it("throws PasswordTooShortError before touching the database", async () => {
    const deps = { audit: jest.fn(), users: { findById: jest.fn(), updateProfile: jest.fn(), updatePassword: jest.fn() } };
    await expect(changePassword("user-1", "current", "short", deps)).rejects.toThrow(PasswordTooShortError);
    expect(deps.users.findById).not.toHaveBeenCalled();
  });

  it("throws UserNotFoundError when the user doesn't exist", async () => {
    const deps = { audit: jest.fn(), users: { findById: jest.fn().mockResolvedValue(null), updateProfile: jest.fn(), updatePassword: jest.fn() } };
    await expect(changePassword("missing", "current", "newpassword1", deps)).rejects.toThrow(UserNotFoundError);
  });

  it("throws IncorrectPasswordError when the current password doesn't match", async () => {
    const realHash = await bcrypt.hash("correct-password", 10);
    const deps = {
      audit: jest.fn(),
      users: { findById: jest.fn().mockResolvedValue(makeUser({ passwordHash: realHash })), updateProfile: jest.fn(), updatePassword: jest.fn() },
    };

    await expect(changePassword("user-1", "wrong-password", "newpassword1", deps)).rejects.toThrow(IncorrectPasswordError);
    expect(deps.users.updatePassword).not.toHaveBeenCalled();
  });

  it("hashes and stores the new password when the current one is correct", async () => {
    const realHash = await bcrypt.hash("correct-password", 10);
    const deps = {
      audit: jest.fn(),
      users: {
        findById: jest.fn().mockResolvedValue(makeUser({ passwordHash: realHash })),
        updateProfile: jest.fn(),
        updatePassword: jest.fn().mockResolvedValue(undefined),
      },
    };

    await changePassword("user-1", "correct-password", "newpassword1", deps);

    expect(deps.users.updatePassword).toHaveBeenCalledTimes(1);
    const [calledUserId, storedHash] = deps.users.updatePassword.mock.calls[0];
    expect(calledUserId).toBe("user-1");
    expect(await bcrypt.compare("newpassword1", storedHash)).toBe(true);
  });
});

describe("student facts", () => {
  const input = { cgpa: 8.4, branch: "CSE", batch: 2028, phone: null, availableForPlacement: false };
  const makeUsers = (user: User) => ({
    findById: jest.fn().mockResolvedValue(user),
    replaceFacts: jest.fn(async (_id: string, saved: object) => ({ ...user, ...saved }) as User),
  });

  it("shows missing facts as unknown, and a new student as available", async () => {
    await expect(getProfile("user-1", makeUsers(makeUser()))).resolves.toEqual({
      name: "Student One",
      cgpa: null,
      branch: null,
      batch: null,
      phone: null,
      availableForPlacement: true,
    });
  });

  it("marks what a student enters as theirs, and leaves out an empty fact", async () => {
    const users = makeUsers(makeUser());
    const profile = await saveProfile("user-1", { ...input, cgpa: null }, users);

    expect(profile).toMatchObject({ cgpa: null, branch: { value: "CSE", source: "STUDENT" }, availableForPlacement: false });
    expect(users.replaceFacts.mock.calls[0][1]).toMatchObject({
      facts: { branch: { value: "CSE", source: "STUDENT" }, batch: { value: 2028, source: "STUDENT" } },
    });
    expect(users.replaceFacts.mock.calls[0][1]).not.toHaveProperty("facts.cgpa");
  });

  it("keeps facts from the placement cell, and refuses to change them", async () => {
    const users = makeUsers(makeUser({ facts: { cgpa: { value: 8.4, source: "OFFICER" } } }));

    await expect(saveProfile("user-1", input, users)).resolves.toMatchObject({ cgpa: { value: 8.4, source: "OFFICER" } });
    for (const cgpa of [9.9, null]) {
      await expect(saveProfile("user-1", { ...input, cgpa }, users)).rejects.toMatchObject({
        code: "CONFLICT",
        fields: { cgpa: expect.any(String) },
      });
    }
    expect(users.replaceFacts).toHaveBeenCalledTimes(1);
  });
});
