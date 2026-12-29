import bcrypt from "bcryptjs";
import { EmailAlreadyRegisteredError } from "@/lib/db/repositories/userRepository";
import { addUser } from "@/lib/services/addUserService";

const input = { role: "ADMIN" as const, email: "officer@college.example", name: "Meera", password: "a-long-password" };
const student = { ...input, role: "STUDENT" as const, email: " Asha@College.example ", branch: "CSE" as const, cgpa: 8.1, batch: 2027 };

function makeDeps(existing: unknown = null) {
  return {
    users: {
      findByEmail: jest.fn().mockResolvedValue(existing),
      create: jest.fn().mockImplementation(async (user) => ({ _id: "officer-1", ...user })),
    },
    saveProfile: jest.fn(),
    audit: jest.fn(),
  };
}

describe("addUser", () => {
  it("creates an officer with a hashed password and records it", async () => {
    const deps = makeDeps();
    await addUser(input, deps);

    const created = deps.users.create.mock.calls[0][0];
    expect(created).toMatchObject({ email: input.email, name: "Meera", role: "ADMIN" });
    expect(await bcrypt.compare(input.password, created.passwordHash)).toBe(true);
    expect(deps.audit).toHaveBeenCalledWith({ action: "OFFICER_CREATED", actorId: null, targetId: "officer-1" });
  });

  it("refuses an email that is already used, so it can't take over an account", async () => {
    const deps = makeDeps({ _id: "student-1" });
    await expect(addUser(input, deps)).rejects.toThrow(EmailAlreadyRegisteredError);
    expect(deps.users.create).not.toHaveBeenCalled();
  });

  it.each([
    ["a bad email", { ...input, email: "nope" }],
    ["an empty name", { ...input, name: "  " }],
    ["a short password", { ...input, password: "short" }],
  ])("refuses %s", async (_name, bad) => {
    const deps = makeDeps();
    await expect(addUser(bad, deps)).rejects.toThrow();
    expect(deps.users.create).not.toHaveBeenCalled();
  });

  it("adds a student who can sign in at once, with their facts and a lower-case email", async () => {
    const deps = makeDeps();
    await addUser(student, deps);

    expect(deps.users.create.mock.calls[0][0]).toMatchObject({ email: "asha@college.example", role: "STUDENT" });
    expect(deps.users.create.mock.calls[0][0]).not.toHaveProperty("emailVerified");
    expect(deps.saveProfile).toHaveBeenCalledWith("officer-1", { branch: "CSE", cgpa: 8.1, batch: 2027, phone: null, availableForPlacement: true });
    expect(deps.audit).toHaveBeenCalledWith({ action: "STUDENT_ADDED", actorId: null, targetId: "officer-1" });
  });

  it.each([
    ["an unknown branch", { branch: "XYZ" as never }],
    ["a CGPA over 10", { cgpa: 81 }],
    ["a CGPA that is not a number", { cgpa: Number("eight") }],
  ])("refuses %s before it makes the account", async (_name, bad) => {
    const deps = makeDeps();
    await expect(addUser({ ...student, ...bad }, deps)).rejects.toThrow();
    expect(deps.users.create).not.toHaveBeenCalled();
  });
});
