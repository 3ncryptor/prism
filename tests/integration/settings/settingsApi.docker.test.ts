import { ObjectId, type Db } from "mongodb";
import * as accept from "@/app/api/auth/accept-invite/route";
import * as officers from "@/app/api/admin/officers/route";
import * as skills from "@/app/api/admin/skills/route";
import type { Result } from "@/lib/http/result";
import { callRunner } from "@/lib/jobs/enqueue";
import { logger } from "@/lib/logger";
import { getScoring } from "@/lib/services/scoringService";
import { getSkills, type SkillRow } from "@/lib/services/skillService";
import { startAiService } from "../aiService";
import { codeOf, dataOf, type Answer } from "../resumes/api";
import { json, request, signedIn } from "../resumes/session";
import { startTestDatabase } from "../testDatabase";

jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("../../../lib/auth/session", () => ({
  getSession: async () => jest.requireActual("../resumes/session").signedIn,
}));

jest.setTimeout(60_000);

const none = { params: Promise.resolve({}) };
type Handler = (request: Request, context: typeof none) => Promise<Response>;

async function call<T = unknown>(handler: Handler, path: string, init?: RequestInit): Promise<Answer<T>> {
  const response = await handler(request(path, init), none);
  return { status: response.status, body: (await response.json()) as Result<T> };
}

const SKILLS = "/api/admin/skills";
const add = (label: string, aliases: string[] = [], implies: string[] = []) =>
  call<{ name: string }>(skills.POST, SKILLS, json("POST", { label, aliases, implies }));
const setAliases = (name: string, aliases: string[]) => call(skills.PATCH, SKILLS, json("PATCH", { name, aliases }));
const remove = (name: string) => call(skills.DELETE, SKILLS, json("DELETE", { name }));
const list = () => call<{ skills: SkillRow[] }>(skills.GET, SKILLS);
const invite = (email: string) => call(officers.POST, "/api/admin/officers", json("POST", { email }));
const join = (body: unknown) => call(accept.POST, "/api/auth/accept-invite", json("POST", body));

describe("settings with the real AI service and MongoDB", () => {
  const originalEnv = { ...process.env };
  const cleanUp: (() => Promise<void>)[] = [];
  const officer = new ObjectId().toString();
  let db: Db;

  beforeAll(async () => {
    const database = await startTestDatabase();
    db = database.db;
    cleanUp.push(database.stop);
    const settings = { MONGODB_URI: database.uri, AI_SERVICE_SECRET: "a".repeat(32), AI_MODE: "off", GEMINI_API_KEY: "" };
    const service = await startAiService(settings);
    cleanUp.push(service.stop);
    Object.assign(process.env, settings, { AI_SERVICE_URL: service.url, APP_ENV: "test", SMTP_HOST: "" });
  }, 120_000);

  afterAll(async () => {
    for (const stop of cleanUp.reverse()) await stop();
    process.env = originalEnv;
  }, 30_000);

  beforeEach(async () => {
    for (const { name } of await db.listCollections().toArray()) await db.collection(name).deleteMany({});
    signedIn.user = { id: officer, role: "ADMIN" };
  });

  describe("skills", () => {
    it("are added, found under every form, and put right in resumes already read", async () => {
      const text = "Ran the order service on a kube-farm with Zigbee Mesh";
      await db.collection<{ _id: string }>("proofItems").insertOne({
        _id: "v1:p1", itemKey: "p1", studentId: "s1", resumeId: "r1", resumeVersionId: "v1", type: "PROJECT", title: "Orders", text, skills: [],
      } as { _id: string });

      expect(dataOf(await add("Zigbee Mesh", ["zigbee net"], ["python"]))).toEqual({ name: "zigbee mesh" });
      expect((await setAliases("kubernetes", ["Kube Farm", "kube farm", "k8s"])).status).toBe(200);
      await callRunner();

      const entry = await db.collection<{ _id: string; skills: { name: string }[] }>("proofItems").findOne({ _id: "v1:p1" });
      expect(entry?.skills.map(({ name }) => name)).toEqual(["containers", "kubernetes", "python", "zigbee mesh"]);
      const [first, ...rest] = dataOf(await list()).skills;
      expect(first).toMatchObject({ label: "Zigbee Mesh", isAdded: true, implies: ["Python"], jobs: 0 });
      expect(rest.find(({ name }) => name === "kubernetes")?.addedAliases).toEqual(["Kube Farm"]);
      expect(await db.collection("jobQueue").countDocuments({ type: "skills.refresh", state: "DONE" })).toBe(2);
      expect(await db.collection("auditLogs").countDocuments({ action: "SKILLS_CHANGED", actorId: officer })).toBe(2);
    });

    it("can't take the name of another skill", async () => {
      expect((await add("K8s")).body).toMatchObject({ error: { code: "CONFLICT", fields: { label: "Kubernetes is already on the list." } } });
      expect((await add("Zed", ["py"])).body).toMatchObject({ error: { fields: { aliases: '"py" already means Python.' } } });
      expect((await setAliases("react", ["python"])).status).toBe(409);
      expect(codeOf(await add("Zed", [], ["nothing"]))).toEqual([400, "INVALID"]);
      expect(codeOf(await add("a|b"))).toEqual([400, "INVALID"]);
      expect(codeOf(await setAliases("nothing", []))).toEqual([404, "NOT_FOUND"]);
      expect(await db.collection("skills").countDocuments({})).toBe(0);
    });

    it("are removed only when an officer added them and no checklist asks for them", async () => {
      dataOf(await add("Zig"));
      dataOf(await add("Zigbee", [], ["zig"]));
      await db.collection("checklists").insertOne({ jobId: "j", items: [{ skills: [], acceptEquivalents: ["zig"] }] });
      expect(codeOf(await remove("zig"))).toEqual([409, "CONFLICT"]);
      expect(codeOf(await remove("python"))).toEqual([409, "CONFLICT"]);
      expect(codeOf(await remove("nothing"))).toEqual([404, "NOT_FOUND"]);

      await db.collection("checklists").deleteMany({});
      expect((await remove("zig")).status).toBe(200);
      const left = (await getSkills()).filter(({ name }) => name.startsWith("zig"));
      expect(left).toEqual([{ name: "zigbee", label: "Zigbee", aliases: [], implies: [] }]);
    });

    it("keep both changes of two officers, or refuse one", async () => {
      const answers = await Promise.all(["Zig", "Zed", "Zeplin"].map((label) => add(label)));
      const saved = answers.filter(({ status }) => status === 201).length;
      expect(answers.every(({ status }) => status === 201 || status === 409)).toBe(true);
      expect(await db.collection("skills").findOne({})).toMatchObject({ version: saved });
      expect((await getSkills()).filter(({ name }) => ["zig", "zed", "zeplin"].includes(name))).toHaveLength(saved);
    });
  });

  it("shows the scoring numbers of the AI service", async () => {
    expect(await getScoring(officer)).toMatchObject({ version: 1, marks: { aResult: 1 }, groups: { strong: 75 } });
  });

  describe("officers", () => {
    /** The link as it would be emailed. Without SMTP it goes to the log. */
    async function linkFor(email: string): Promise<string> {
      const log = jest.spyOn(logger, "info").mockImplementation(() => undefined);
      expect((await invite(email)).status).toBe(201);
      const [{ url }] = log.mock.calls.at(-1) as unknown as [{ url: string }];
      log.mockRestore();
      return new URL(url).searchParams.get("token")!;
    }

    it("join by invitation, once, with the invited email", async () => {
      const token = await linkFor("new.officer@example.test");
      const stored = await db.collection("officerInvites").findOne({});
      expect(JSON.stringify(stored)).not.toContain(token);
      expect(await db.collection("users").countDocuments({})).toBe(0);

      const body = { token, name: "New Officer", password: "long enough", email: "someone.else@example.test", role: "ADMIN" };
      signedIn.user = null;
      const answers = await Promise.all([join(body), join(body)]);
      expect(answers.map(({ status }) => status).sort()).toEqual([200, 400]);
      const [user, ...others] = await db.collection("users").find().toArray();
      expect(others).toEqual([]);
      expect(user).toMatchObject({ email: "new.officer@example.test", role: "ADMIN", name: "New Officer" });

      const audit = await db.collection("auditLogs").find().toArray();
      expect(audit.map(({ action }) => action).sort()).toEqual(["OFFICER_CREATED", "OFFICER_INVITED"]);
      expect(JSON.stringify(audit)).not.toContain("example.test");
    });

    it("can use only the newest link, and not after it ran out", async () => {
      const first = await linkFor("a@example.test");
      const second = await linkFor("a@example.test");
      const person = { name: "A", password: "long enough" };
      expect((await join({ token: first, ...person })).status).toBe(400);
      expect(codeOf(await join({ token: second, name: "A", password: "short" }))).toEqual([400, "INVALID"]);
      await db.collection("officerInvites").updateOne({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      expect((await join({ token: second, ...person })).status).toBe(400);
      expect(await db.collection("users").countDocuments({})).toBe(0);
    });

    it("never take over an account that exists", async () => {
      const token = await linkFor("b@example.test");
      await db.collection("users").insertOne({ email: "b@example.test", role: "STUDENT", name: "B", passwordHash: "x" });
      expect(codeOf(await join({ token, name: "B", password: "long enough" }))).toEqual([409, "CONFLICT"]);
      expect(codeOf(await invite("b@example.test"))).toEqual([409, "CONFLICT"]);
      expect(await db.collection("users").findOne({ email: "b@example.test" })).toMatchObject({ role: "STUDENT" });
    });

    it("can't flood one inbox", async () => {
      for (let n = 0; n < 3; n++) expect((await invite("c@example.test")).status).toBe(201);
      expect((await invite("c@example.test")).status).toBe(429);
    });
  });

  it("refuses students and visitors on every route", async () => {
    const calls = [list, () => add("Zig"), () => setAliases("react", []), () => remove("zig"), () => invite("d@example.test"), () => call(officers.GET, "/api/admin/officers")];
    signedIn.user = { id: new ObjectId().toString(), role: "STUDENT" };
    for (const work of calls) expect(codeOf(await work())).toEqual([403, "FORBIDDEN"]);
    signedIn.user = null;
    for (const work of calls) expect(codeOf(await work())).toEqual([401, "UNAUTHENTICATED"]);
    expect(await db.collection("skills").countDocuments({})).toBe(0);
  });
});
