import { ObjectId, type Db } from "mongodb";
import { GET, PUT } from "@/app/api/profile/route";
import { startTestDatabase } from "../testDatabase";
import { json, request, signedIn } from "./session";

jest.mock("../../../lib/auth/session", () => ({ getSession: async () => jest.requireActual("./session").signedIn }));

const noParams = { params: Promise.resolve({}) };
const facts = { cgpa: 8.4, branch: "CSE", batch: 2028, phone: "98765 43210", availableForPlacement: true };

describe("profile API (real MongoDB via Docker)", () => {
  let db: Db;
  let stop: () => Promise<void>;
  const id = new ObjectId();

  beforeAll(async () => {
    ({ db, stop } = await startTestDatabase());
    await db.collection("users").insertOne({ _id: id, name: "Asha Verma", role: "STUDENT", email: "a@example.test", passwordHash: "secret" });
    signedIn.user = { id: id.toString(), role: "STUDENT" };
  }, 120_000);
  afterAll(async () => stop(), 30_000);

  const save = async (body: unknown) => {
    const response = await PUT(request("/api/profile", json("PUT", body)), noParams);
    return { status: response.status, body: await response.json() };
  };

  it("saves facts with their source, reads them back and clears them", async () => {
    expect((await save(facts)).status).toBe(200);

    const { data } = await (await GET(request("/api/profile"), noParams)).json();
    expect(data.profile).toEqual({
      name: "Asha Verma",
      cgpa: { value: 8.4, source: "STUDENT" },
      branch: { value: "CSE", source: "STUDENT" },
      batch: { value: 2028, source: "STUDENT" },
      phone: "98765 43210",
      availableForPlacement: true,
    });

    await save({ ...facts, cgpa: null, phone: null, availableForPlacement: false });
    const user = await db.collection("users").findOne({ _id: id });
    expect(user).toMatchObject({ availableForPlacement: false, passwordHash: "secret" });
    expect(user).not.toHaveProperty("facts.cgpa");
    expect(user).not.toHaveProperty("phone");
  });

  it.each([
    ["cgpa", 11],
    ["cgpa", 0],
    ["batch", 28],
    ["branch", " "],
    ["availableForPlacement", undefined],
  ])("refuses %s = %s and names the field", async (field, value) => {
    const answer = await save({ ...facts, [field]: value });
    expect(answer.status).toBe(400);
    expect(answer.body.error.fields).toHaveProperty(field);
  });
});
