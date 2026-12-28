import { getProfile, saveProfile } from "@/lib/services/profileService";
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
