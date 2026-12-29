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

const USUAL = { good: 55, strong: 75, goodCoreMisses: 1, listed: 0.35, nice: 0.2 };
/** Good starts lower, and a skill that is only listed counts for more. */
const WIDE = { good: 35, strong: 62, goodCoreMisses: 2, listed: 0.6, nice: 0.3 };

const listed = (id: string) => ({
  itemId: id, mark: 0.35, chances: { a: 0, b: 0, c: 0, d: 1, e: 0 }, basis: "AI", clear: true, proofItemId: null,
});
/** Both skills only in the skills list: 35 of 100 with the usual numbers, 60 with the wide ones. */
const onlyListed = (name: string, n: number) => {
  const marks = [listed("react"), listed("docker")];
  const resume = { resumeId: `r-${n}`, versionId: `v-${n}`, role: "AI", hasHiddenText: false, canSendToAi: true };
  return { name, group: "PARTIAL" as const, result: { marks, score: 35, resumes: [{ resume, fit: 1, state: "READ", marks, notes: [] }] } };
};

describe("tuning one job", () => {
  const officer = new ObjectId().toString();
  let db: Db;
  let stop: () => Promise<void>;
  let service: Awaited<ReturnType<typeof startAiService>>;

  beforeAll(async () => {
    const database = await startTestDatabase();
    ({ db, stop } = database);
    process.env.AI_SERVICE_SECRET = randomBytes(32).toString("hex");
    service = await startAiService({ MONGODB_URI: process.env.MONGODB_URI!, AI_SERVICE_SECRET: process.env.AI_SERVICE_SECRET });
    process.env.AI_SERVICE_URL = service.url;
  }, 90_000);
  afterAll(async () => {
    await service?.stop();
    await stop();
  });
  beforeEach(async () => {
    for (const { name } of await db.listCollections().toArray()) await db.collection(name).deleteMany({});
    signedIn.user = { id: officer, role: "ADMIN" };
    process.env.AI_SERVICE_URL = service.url;
  });

  const strong = { name: "Asha", group: "STRONG" as const };

  it("shows who would come in, then ranks the run with exactly that", async () => {
    const { runId, ids } = await addMadeUpRun(db, [strong, onlyListed("Bela", 1)], { groups: {} });

    const { preview: now } = dataOf(await api.previewTuning(runId));
    expect(now).toMatchObject({ tuning: USUAL, usual: USUAL, comesIn: [], leaves: [], missedBefore: null });

    const { preview } = dataOf(await api.previewTuning(runId, WIDE));
    expect(preview).toMatchObject({ tuning: WIDE, comesIn: ["Bela"], leaves: [], groups: { STRONG: 1, GOOD: 1 } });
    expect(await db.collection("runResults").countDocuments({ runId, group: "GOOD" })).toBe(0);

    expect(dataOf(await api.tune(runId, WIDE))).toEqual({ groups: preview.groups });
    const page = dataOf(await api.results(runId, { group: "GOOD" }));
    expect(page.rows).toMatchObject([{ studentId: ids[1], name: "Bela", position: 2 }]);
    expect(await db.collection("auditLogs").find().toArray()).toMatchObject([{ action: "RUN_TUNED", actorId: officer, targetId: runId }]);
  });

  it("says how many students missed before would be found, once there are enough", async () => {
    const { jobId, runId, ids } = await addMadeUpRun(db, Array.from({ length: 5 }, (_, n) => onlyListed(`Student ${n}`, n)), { groups: {} });
    for (const id of ids.slice(1)) await api.shortlist(jobId, id, { reason: "Knows this well" });
    expect(dataOf(await api.previewTuning(runId, WIDE)).preview.missedBefore).toBeNull();

    await api.shortlist(jobId, ids[0], { reason: "Knows this well" });
    expect(dataOf(await api.previewTuning(runId, WIDE)).preview.missedBefore).toEqual({ cases: 5, found: 5 });
    expect(dataOf(await api.previewTuning(runId, USUAL)).preview.missedBefore).toEqual({ cases: 5, found: 0 });
  });

  it("refuses what students can see, wrong numbers and anyone else", async () => {
    const { runId } = await addMadeUpRun(db, [strong], { isPublished: true, groups: {} });
    expect(codeOf(await api.tune(runId, WIDE))).toEqual([409, "CONFLICT"]);
    expect(codeOf(await api.tune(runId, { ...WIDE, good: 70, strong: 62 }))).toEqual([400, "INVALID"]);
    expect(codeOf(await api.tune(runId, { ...WIDE, listed: 2 }))).toEqual([400, "INVALID"]);
    expect(codeOf(await api.tune("gone", WIDE))).toEqual([404, "NOT_FOUND"]);
    signedIn.user = { id: officer, role: "STUDENT" };
    expect(codeOf(await api.previewTuning(runId, WIDE))).toEqual([403, "FORBIDDEN"]);
    expect(codeOf(await api.tune(runId, WIDE))).toEqual([403, "FORBIDDEN"]);
  });
});
