import bcrypt from "bcryptjs";
import { EmailAlreadyRegisteredError } from "@/lib/db/repositories/userRepository";
import { createOfficer } from "@/lib/services/officerService";

const input = { email: "officer@college.example", name: "Meera", password: "a-long-password" };

function makeDeps(existing: unknown = null) {
  return {
    users: {
      findByEmail: jest.fn().mockResolvedValue(existing),
      create: jest.fn().mockImplementation(async (user) => ({ _id: "officer-1", ...user })),
    },
    audit: jest.fn(),
  };
}

describe("createOfficer", () => {
  it("creates an officer with a hashed password and records it", async () => {
    const deps = makeDeps();
    await createOfficer(input, deps);

    const created = deps.users.create.mock.calls[0][0];
    expect(created).toMatchObject({ email: input.email, name: "Meera", role: "ADMIN" });
    expect(await bcrypt.compare(input.password, created.passwordHash)).toBe(true);
    expect(deps.audit).toHaveBeenCalledWith({ action: "OFFICER_CREATED", actorId: null, targetId: "officer-1" });
  });

  it("refuses an email that is already used, so it can't take over an account", async () => {
    const deps = makeDeps({ _id: "student-1" });
    await expect(createOfficer(input, deps)).rejects.toThrow(EmailAlreadyRegisteredError);
    expect(deps.users.create).not.toHaveBeenCalled();
  });

  it.each([
    ["a bad email", { ...input, email: "nope" }],
    ["an empty name", { ...input, name: "  " }],
    ["a short password", { ...input, password: "short" }],
  ])("refuses %s", async (_name, bad) => {
    const deps = makeDeps();
    await expect(createOfficer(bad, deps)).rejects.toThrow();
    expect(deps.users.create).not.toHaveBeenCalled();
  });
});
