import bcrypt from "bcryptjs";
import {
  changePassword,
  deleteAccount,
  getAccount,
  IncorrectPasswordError,
  PasswordTooShortError,
  renameAccount,
  UserNotFoundError,
} from "@/lib/services/accountService";
import type { User } from "@/lib/schemas/user";

const PASSWORD = "correct-password";
let passwordHash: string;

function makeDeps(user: Partial<User> | null = {}, officers = 1) {
  const found: User | null = user && {
    _id: "user-1",
    email: "asha@college.example",
    name: "Asha",
    role: "STUDENT",
    passwordHash,
    sessionVersion: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...user,
  };
  return {
    audit: jest.fn(),
    deleteAllResumes: jest.fn(),
    deleteResults: jest.fn(),
    deleteViews: jest.fn(),
    deleteThreads: jest.fn(),
    users: {
      findById: jest.fn().mockResolvedValue(found),
      rename: jest.fn(async (_id: string, name: string) => found && { ...found, name }),
      updatePassword: jest.fn(),
      countOfficers: jest.fn().mockResolvedValue(officers),
      remove: jest.fn(),
    },
  };
}

beforeAll(async () => {
  passwordHash = await bcrypt.hash(PASSWORD, 4);
});

it("shows the name, email and role, and nothing else", async () => {
  await expect(getAccount("user-1", makeDeps())).resolves.toEqual({ name: "Asha", email: "asha@college.example", role: "STUDENT" });
  await expect(renameAccount("user-1", "Asha Rao", makeDeps())).resolves.toMatchObject({ name: "Asha Rao" });
  await expect(getAccount("gone", makeDeps(null))).rejects.toThrow(UserNotFoundError);
  await expect(renameAccount("gone", "X", makeDeps(null))).rejects.toThrow(UserNotFoundError);
});

describe("changePassword", () => {
  it("saves a hash of the new password", async () => {
    const deps = makeDeps();
    await changePassword("user-1", PASSWORD, "newpassword1", deps);

    const [id, hash] = deps.users.updatePassword.mock.calls[0];
    expect(id).toBe("user-1");
    expect(await bcrypt.compare("newpassword1", hash)).toBe(true);
    expect(deps.audit).toHaveBeenCalledWith({ action: "PASSWORD_CHANGED", actorId: "user-1", targetId: "user-1" });
  });

  it("refuses a short password, a wrong password and a missing account", async () => {
    const deps = makeDeps();
    await expect(changePassword("user-1", PASSWORD, "short", deps)).rejects.toThrow(PasswordTooShortError);
    await expect(changePassword("user-1", "wrong", "newpassword1", deps)).rejects.toThrow(IncorrectPasswordError);
    await expect(changePassword("gone", PASSWORD, "newpassword1", makeDeps(null))).rejects.toThrow(UserNotFoundError);
    expect(deps.users.updatePassword).not.toHaveBeenCalled();
  });
});

describe("deleteAccount", () => {
  it("removes a student's resumes and results before the account", async () => {
    const deps = makeDeps();
    await deleteAccount("user-1", PASSWORD, deps);

    expect(deps.deleteAllResumes).toHaveBeenCalledWith("user-1");
    expect(deps.deleteResults).toHaveBeenCalledWith("user-1");
    expect(deps.users.remove).toHaveBeenCalledWith("user-1");
    expect(deps.deleteAllResumes.mock.invocationCallOrder[0]).toBeLessThan(deps.users.remove.mock.invocationCallOrder[0]);
  });

  it("keeps the account when the password is wrong or the resumes could not be removed", async () => {
    const deps = makeDeps();
    await expect(deleteAccount("user-1", "wrong", deps)).rejects.toThrow(IncorrectPasswordError);
    deps.deleteAllResumes.mockRejectedValue(new Error("down"));
    await expect(deleteAccount("user-1", PASSWORD, deps)).rejects.toThrow("down");
    expect(deps.users.remove).not.toHaveBeenCalled();
  });

  it("keeps the last officer", async () => {
    const last = makeDeps({ role: "ADMIN" }, 1);
    await expect(deleteAccount("user-1", PASSWORD, last)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(last.users.remove).not.toHaveBeenCalled();

    const oneOfTwo = makeDeps({ role: "ADMIN" }, 2);
    await deleteAccount("user-1", PASSWORD, oneOfTwo);
    expect(oneOfTwo.users.remove).toHaveBeenCalled();
    expect(oneOfTwo.deleteAllResumes).not.toHaveBeenCalled();
    expect(oneOfTwo.deleteResults).not.toHaveBeenCalled();
  });
});
