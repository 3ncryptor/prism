import { randomBytes } from "node:crypto";
import { ObjectId, type Db } from "mongodb";
import { startAiService } from "../aiService";
import { codeOf, dataOf } from "../resumes/api";
import { signedIn } from "../resumes/session";
import { startTestDatabase } from "../testDatabase";
import { officerApi as api } from "./api";
import { addMadeUpRun } from "./results";

jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("../../../lib/auth/session", () => ({
  getSession: async () => jest.requireActual("../resumes/session").signedIn,
}));
jest.setTimeout(60_000);

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
const WEEK = 7 * 24 * 60;

describe("GET /api/admin/quality", () => {
  let db: Db;
  let stop: () => Promise<void>;
  let service: Awaited<ReturnType<typeof startAiService>>;

  beforeAll(async () => {
    ({ db, stop } = await startTestDatabase());
    process.env.AI_SERVICE_SECRET = randomBytes(32).toString("hex");
    service = await startAiService({ MONGODB_URI: process.env.MONGODB_URI!, AI_SERVICE_SECRET: process.env.AI_SERVICE_SECRET });
  }, 90_000);
  afterAll(async () => {
    await service?.stop();
    await stop();
  });
  beforeEach(async () => {
    for (const { name } of await db.listCollections().toArray()) await db.collection(name).deleteMany({});
    signedIn.user = { id: new ObjectId().toString(), role: "ADMIN" };
    process.env.AI_SERVICE_URL = service.url;
  });

  it("is calm when nothing has happened", async () => {
    expect(dataOf(await api.quality())).toMatchObject({
      aiService: "ok", waiting: { reading: { count: 0, pause: null }, uploads: { count: 0, oldest: null } }, problems: [], toSettle: 0, medianRunSeconds: null, lastBackupAt: null,
    });
  });

  it("counts problems of this week, waiting uploads and students to settle", async () => {
    await addMadeUpRun(db, [{ name: "Asha", group: "NEEDS_LOOK" }], { groups: { NEEDS_LOOK: 1 }, createdAt: ago(12), finishedAt: ago(10) });
    const call = { role: "judge", result: "timeout", createdAt: ago(5) };
    await db.collection("aiCalls").insertMany([{ ...call }, { ...call, createdAt: ago(50) }, { ...call, result: "ok" }, { ...call, createdAt: ago(WEEK + 5) }]);
    await db.collection("resumes").insertMany([
      { studentId: "a", status: "FAILED", error: { code: "SCAN" }, updatedAt: ago(3) },
      { studentId: "b", status: "UPLOADED", createdAt: ago(4), updatedAt: ago(4) },
    ]);

    await db.collection("resumes").insertMany(["read", "unread"].map((id) => ({ studentId: id, status: "READY", isPublished: true, activeVersionId: id })));
    await db.collection("resumeVersions").insertMany([{ _id: "read" as never, resumeId: "read", aiReading: { state: "READ" } }, { _id: "unread" as never, resumeId: "unread", aiReading: null }]);
    const until = new Date(Date.now() + 3600_000);
    await db.collection("jobQueue").insertOne({ _id: "w" as never, key: "w", type: "resume.read", state: "WAITING", waitReason: "QuotaReached", runAfter: until });

    const quality = dataOf(await api.quality());

    expect(quality.waiting.reading).toEqual({ count: 1, pause: { reason: "LIMIT", until: until.toISOString() } });
    expect(quality.problems.map(({ kind, at, code, count }) => [kind, at, code, count])).toEqual([["NOT_READ", "resume.read", "SCAN", 1], ["NO_ANSWER", "judge", "timeout", 2]]);
    expect(quality).toMatchObject({ toSettle: 1, waiting: { uploads: { count: 1 } } });
    expect(quality.medianRunSeconds).toBeCloseTo(120, 0);
    expect(quality.storage.usedBytes).toBeGreaterThan(0);
    expect(quality.usage?.models.length).toBeGreaterThan(0);
  });

  it("still answers when the AI service is down, and only to an officer", async () => {
    process.env.AI_SERVICE_URL = "http://127.0.0.1:9";
    expect(dataOf(await api.quality())).toMatchObject({ aiService: "down", usage: null });
    signedIn.user = { id: new ObjectId().toString(), role: "STUDENT" };
    expect(codeOf(await api.quality())).toEqual([403, "FORBIDDEN"]);
  });
});
