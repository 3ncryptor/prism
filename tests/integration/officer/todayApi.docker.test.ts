import { ObjectId, type Db } from "mongodb";
import { NO_GOALS } from "@/lib/schemas/goals";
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

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
const unknown = { rules: [{ rule: "MIN_CGPA", result: "UNKNOWN", blocking: true }] };

describe("GET /api/admin/today", () => {
  let db: Db;
  let stop: () => Promise<void>;

  beforeAll(async () => ({ db, stop } = await startTestDatabase()), 60_000);
  afterAll(() => stop());
  beforeEach(async () => {
    for (const { name } of await db.listCollections().toArray()) await db.collection(name).deleteMany({});
    signedIn.user = { id: new ObjectId().toString(), role: "ADMIN" };
  });

  const versions = async () => db.collection("resumes").updateMany({}, { $set: { activeVersionId: "v" } });
  const kinds = async () => dataOf(await api.today()).todo.map(({ kind }) => kind);

  it("shows only the first steps on the first day", async () => {
    expect(dataOf(await api.today())).toEqual({
      setup: { hasCompany: false, hasJob: false, hasStudents: false }, students: 0, jobs: 0, kpis: null, goals: NO_GOALS, todo: [], openJobs: [], season: "UNKNOWN", withoutYear: 0,
    });
  });

  it("lists what waits for the officer, and where each open job is", async () => {
    const { jobId, runId, ids } = await addMadeUpRun(
      db,
      [{ name: "Asha", group: "STRONG" }, { name: "Bela", group: "NEEDS_LOOK", result: unknown }, { name: "Chad", group: "NOT_ELIGIBLE", user: { facts: { branch: { value: "ME", source: "STUDENT" } } } }],
      { groups: { STRONG: 1, NEEDS_LOOK: 1, NOT_ELIGIBLE: 1 }, isPublished: true, newResults: 1 },
    );
    await versions();
    const waiting = await db.collection("runResults").findOne({ studentId: ids[0] });
    await db.collection("runUpdates").insertOne({ ...waiting, _id: new ObjectId(), updatedAt: daysAgo(2) });

    const today = dataOf(await api.today());

    expect(today).toMatchObject({ setup: { hasCompany: true, hasJob: true, hasStudents: true }, students: 3, jobs: 1 });
    expect(today.kpis).toEqual({ placed: { value: 0, of: 3, previous: 0 }, neverShortlisted: null, daysToShortlist: null, offersPer10Sent: null });
    expect(today.todo).toEqual([
      expect.objectContaining({ kind: "NEW_RESULTS", jobId, runId, company: "Acme", students: 1, strong: 1 }),
      expect.objectContaining({ kind: "SETTLE", runId, students: 1, reasons: [{ reason: "MIN_CGPA", students: 1 }] }),
      { kind: "NO_RESUME", since: null, students: 1, branches: [{ branch: "ME", students: 1 }] },
    ]);
    expect(today.openJobs).toEqual([
      expect.objectContaining({ jobId, title: "AI Engineer Intern", stage: "REVIEWING", matches: { good: 1, eligible: 2 } }),
    ]);

    dataOf(await api.settle(runId, ids[1], { resumeId: `resume-${ids[1]}`, decision: "SUITABLE", reason: "Asked" }));
    expect(await kinds()).toEqual(["NEW_RESULTS", "NO_RESUME"]);
  });

  it("follows a job through its stages", async () => {
    const { jobId } = await addMadeUpRun(db, [{ name: "Asha", group: "STRONG" }], { groups: { STRONG: 1 } });
    await versions();
    const stage = async () => dataOf(await api.today()).openJobs.map((job) => job.stage);
    const checklists = db.collection("checklists");

    await db.collection("runs").updateOne({}, { $set: { status: "FAILED", error: { code: "X", message: "The AI service stopped." } } });
    expect([await stage(), await kinds()]).toEqual([["RUN_FAILED"], ["RUN_FAILED"]]);
    await db.collection("runs").deleteMany({});
    expect([await stage(), await kinds()]).toEqual([["READY_TO_MATCH"], ["START_MATCHING"]]);
    await checklists.updateOne({}, { $set: { status: "DRAFT", isEdited: true } });
    expect([await stage(), await kinds()]).toEqual([["CHECKLIST"], ["APPROVE_CHECKLIST"]]);
    // A run nobody works on any more is closed when it is looked at.
    await checklists.updateOne({}, { $set: { status: "APPROVED" } });
    await db.collection("runs").insertOne({ _id: "lost" as never, jobId, checklistVersion: 1, status: "RUNNING", isPublished: false, createdBy: "o", createdAt: new Date() });
    expect(await stage()).toEqual(["RUN_FAILED"]);
    await db.collection("jobs").updateOne({}, { $set: { isOpen: false } });
    expect([await stage(), await kinds()]).toEqual([[], []]);
  });

  it("asks for outcomes a week after sending, also of a closed job", async () => {
    const { jobId, ids } = await addMadeUpRun(db, [{ name: "Asha", group: "STRONG" }, { name: "Bela", group: "GOOD" }], { groups: { STRONG: 1, GOOD: 1 } });
    await versions();
    await db.collection("jobs").updateOne({}, { $set: { isOpen: false, createdAt: daysAgo(12) } });
    const list = (studentId: string, days: number, more: object = {}) =>
      db.collection("shortlists").insertOne({
        jobId, studentId, note: "", overrideReason: null, stage: "SENT", stoppedBy: null, stageDates: { SENT: daysAgo(days) },
        addedBy: "o", createdAt: daysAgo(10), updatedAt: daysAgo(days), ...more,
      });
    await list(ids[0], 9);
    await list(ids[1], 9, { stoppedBy: "TEST" });
    await db.collection("auditLogs").insertOne({ action: "SHORTLIST_EXPORTED", targetId: jobId, actorId: "o", createdAt: daysAgo(9) });

    const today = dataOf(await api.today());

    expect(today.todo).toEqual([expect.objectContaining({ kind: "RECORD_OUTCOMES", jobId, students: 1 })]);
    expect(today.kpis).toMatchObject({ neverShortlisted: { value: 0 }, daysToShortlist: { value: 3 }, offersPer10Sent: { value: 0 } });
  });

  it("keeps the goals of the team, and says who changed them", async () => {
    const goals = { placed: 75, neverShortlisted: 50, daysToShortlist: null, offersPer10Sent: 4 };
    expect(dataOf(await api.setGoals(goals)).goals).toEqual(goals);
    expect(dataOf(await api.today()).goals).toEqual(goals);
    for (const wrong of [{ ...goals, placed: 101 }, { ...goals, daysToShortlist: 0 }, { placed: 75 }]) {
      expect(codeOf(await api.setGoals(wrong))).toEqual([400, "INVALID"]);
    }
    expect(dataOf(await api.today()).goals).toEqual(goals);
    expect(await db.collection("auditLogs").countDocuments({ action: "GOALS_CHANGED", actorId: signedIn.user!.id })).toBe(1);
  });

  it("is for officers only", async () => {
    signedIn.user = { id: new ObjectId().toString(), role: "STUDENT" };
    expect(codeOf(await api.today())).toEqual([403, "FORBIDDEN"]);
  });
});
