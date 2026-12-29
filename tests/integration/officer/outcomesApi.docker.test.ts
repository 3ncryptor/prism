import { ObjectId, type Db } from "mongodb";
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

describe("outcomes after sending", () => {
  const officer = new ObjectId().toString();
  let db: Db;
  let stop: () => Promise<void>;

  beforeAll(async () => ({ db, stop } = await startTestDatabase()), 60_000);
  afterAll(() => stop());
  beforeEach(async () => {
    for (const { name } of await db.listCollections().toArray()) await db.collection(name).deleteMany({});
    signedIn.user = { id: officer, role: "ADMIN" };
  });

  /** A job with everyone on its shortlist. */
  async function addList(names: string[]) {
    const run = await addMadeUpRun(db, names.map((name) => ({ name, group: "STRONG" as const })));
    for (const id of run.ids) dataOf(await api.shortlist(run.jobId, id));
    return run;
  }
  const entry = (studentId: string) => db.collection("shortlists").findOne({ studentId });

  it("records a pasted reply of 12 names in one call", async () => {
    const names = ["Asha", "Bela", "Chad", "Dev", "Esha", "Farhan", "Gita", "Harsh", "Ila", "Jai", "Kavya", "Leela"].map((name) => `${name} Rao`);
    const { jobId, runId, ids } = await addList([...names, "Mira Sen"]);
    expect(dataOf(await api.recordOutcomes(jobId, { studentIds: ids, stage: "SENT", on: "2026-01-05" })).recorded).toHaveLength(13);
    // A later run must not change the group they were sent with.
    await db.collection("runResults").updateMany({ runId }, { $set: { group: "FEW" } });

    const started = performance.now();
    const answer = dataOf(await api.recordOutcomes(jobId, { pasted: names.join("\n"), stage: "INTERVIEWED" }));
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(answer.recorded.map(({ studentId }) => studentId)).toEqual(ids.slice(0, 12));
    expect(answer).toMatchObject({ skipped: [], notMatched: [] });
    expect(await entry(ids[0])).toMatchObject({
      stage: "INTERVIEWED", stoppedBy: null, sentGroup: "STRONG", stageDates: { SENT: new Date("2026-01-05T06:30:00Z"), INTERVIEWED: expect.any(Date) },
    });

    const list = dataOf(await api.outcomes(jobId));
    expect(list.sentAt).toBe("2026-01-05T06:30:00.000Z");
    expect(list.stages.map(({ stage, count }) => [stage, count])).toEqual([["SENT", 13], ["INTERVIEWED", 12], ["OFFER", 0], ["ACCEPTED", 0]]);
    expect(list.stages[1].studentIds.toSorted()).toEqual(ids.slice(0, 12).toSorted());
    expect(list.rows.filter(({ isBehind }) => isBehind).map(({ name }) => name)).toEqual(["Mira Sen"]);
    expect(await db.collection("auditLogs").countDocuments({ action: "OUTCOMES_RECORDED", actorId: officer, targetId: jobId })).toBe(2);
  });

  it("records nothing for a name that fits two students or none, and says so", async () => {
    const { jobId, ids } = await addList(["Dev Shah", "Dev Shah", "Asha Rao"]);
    const answer = dataOf(await api.recordOutcomes(jobId, { pasted: "Dev Shah\nZoya Khan\nAsha Rao", stage: "SENT" }));
    expect(answer.recorded.map(({ name }) => name)).toEqual(["Asha Rao"]);
    expect(answer.notMatched.map(({ text, problem, students }) => [text, problem, students.length])).toEqual([["Dev Shah", "SEVERAL", 2], ["Zoya Khan", "NONE", 0]]);
    expect(await db.collection("shortlists").countDocuments({ stage: "SENT" })).toBe(1);

    expect(dataOf(await api.recordOutcomes(jobId, { studentIds: [ids[1], "stranger"], stage: "SENT" }))).toMatchObject({
      recorded: [{ studentId: ids[1] }], notMatched: [{ text: "stranger", problem: "NONE" }],
    });
  });

  it("keeps the package of an accepted offer, for one student at a time", async () => {
    const { jobId, ids } = await addList(["Asha Rao", "Bela Iyer"]);
    dataOf(await api.recordOutcomes(jobId, { studentIds: ids, stage: "ACCEPTED" }));
    dataOf(await api.recordOutcomes(jobId, { studentIds: [ids[0]], stage: "ACCEPTED", lakhs: 12.5 }));
    // Recorded again without a package: the known one stays.
    dataOf(await api.recordOutcomes(jobId, { studentIds: ids, stage: "ACCEPTED" }));
    expect((await entry(ids[0]))?.lakhs).toBe(12.5);
    expect((await entry(ids[1]))?.lakhs).toBeNull();
    expect(dataOf(await api.student(ids[0])).placement).toMatchObject({ lakhs: 12.5, isByHand: false });

    for (const wrong of [{ studentIds: ids, stage: "ACCEPTED", lakhs: 5 }, { studentIds: [ids[0]], stage: "OFFER", lakhs: 5 }, { studentIds: [ids[0]], stage: "ACCEPTED", lakhs: -1 }]) {
      expect(codeOf(await api.recordOutcomes(jobId, wrong))).toEqual([400, "INVALID"]);
    }
    dataOf(await api.recordOutcomes(jobId, { studentIds: [ids[0]], stage: "OFFER", isCorrection: true }));
    expect((await entry(ids[0]))?.lakhs).toBeNull();
  });

  it("does not let a late reply undo an offer, but lets an officer correct a mistake", async () => {
    const { jobId, ids } = await addList(["Asha Rao", "Bela Iyer"]);
    dataOf(await api.recordOutcomes(jobId, { studentIds: [ids[0]], stage: "OFFER" }));
    expect(dataOf(await api.recordOutcomes(jobId, { studentIds: ids, stage: "INTERVIEWED" }))).toMatchObject({
      recorded: [{ studentId: ids[1] }], skipped: [{ studentId: ids[0], problem: "FURTHER" }],
    });
    expect(dataOf(await api.recordOutcomes(jobId, { studentIds: [ids[1]], reason: "COMMUNICATION" })).recorded).toHaveLength(1);
    expect(await entry(ids[1])).toMatchObject({ stage: "INTERVIEWED", stoppedBy: "COMMUNICATION" });

    expect(codeOf(await api.unlist(jobId, ids[0]))).toEqual([409, "CONFLICT"]);
    dataOf(await api.recordOutcomes(jobId, { studentIds: [ids[0]], stage: null, isCorrection: true }));
    expect(await entry(ids[0])).toMatchObject({ stage: null, stageDates: {}, sentGroup: null });
    dataOf(await api.unlist(jobId, ids[0]));
  });

  it("keeps both changes when two officers record at the same moment", async () => {
    const { jobId, ids } = await addList(["Asha Rao", "Bela Iyer"]);
    dataOf(await api.recordOutcomes(jobId, { studentIds: ids, stage: "SENT" }));
    await Promise.all([
      api.recordOutcomes(jobId, { studentIds: ids, stage: "OFFER" }).then(dataOf),
      api.recordOutcomes(jobId, { studentIds: ids, stage: "INTERVIEWED" }).then(dataOf),
    ]);
    expect(await db.collection("shortlists").distinct("stage")).toEqual(["OFFER"]);
  });

  it("answers for an empty list, wrong input, a missing job and other people", async () => {
    const { jobId } = await addMadeUpRun(db, []);
    expect(dataOf(await api.outcomes(jobId))).toMatchObject({ sentAt: null, rows: [], stages: [{ count: 0 }, { count: 0 }, { count: 0 }, { count: 0 }] });
    expect(dataOf(await api.recordOutcomes(jobId, { pasted: "Asha", stage: "SENT" })).recorded).toEqual([]);
    expect(await db.collection("auditLogs").countDocuments()).toBe(0);
    for (const input of [{}, { pasted: "Asha" }, { pasted: "Asha", stage: "SENT", on: "2999-01-01" }, { studentIds: [{ $ne: 1 }], stage: "SENT" }]) {
      expect(codeOf(await api.recordOutcomes(jobId, input))).toEqual([400, "INVALID"]);
    }
    expect(codeOf(await api.outcomes("nothing"))).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(await api.recordOutcomes("nothing", { pasted: "Asha", stage: "SENT" }))).toEqual([404, "NOT_FOUND"]);

    for (const [user, code] of [[{ id: officer, role: "STUDENT" }, [403, "FORBIDDEN"]], [null, [401, "UNAUTHENTICATED"]]] as const) {
      signedIn.user = user;
      expect(codeOf(await api.outcomes(jobId))).toEqual(code);
      expect(codeOf(await api.recordOutcomes(jobId, { pasted: "Asha", stage: "SENT" }))).toEqual(code);
    }
  });
});
