import { hash } from "bcryptjs";
import { ObjectId, type Db } from "mongodb";
import { deleteAccount } from "@/lib/services/accountService";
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

const UNKNOWN = { rules: [{ rule: "MIN_CGPA", result: "UNKNOWN", blocking: true }], otherwise: "GOOD" };

describe("settling a student who needs a look", () => {
  const officer = new ObjectId().toString();
  let db: Db;
  let stop: () => Promise<void>;

  beforeAll(async () => ({ db, stop } = await startTestDatabase()), 60_000);
  afterAll(() => stop());
  beforeEach(async () => {
    for (const { name } of await db.listCollections().toArray()) await db.collection(name).deleteMany({});
    signedIn.user = { id: officer, role: "ADMIN" };
  });

  const addClass = async () => {
    const made = await addMadeUpRun(db, [
      { name: "Asha", group: "NEEDS_LOOK", result: UNKNOWN }, { name: "Bela", group: "NEEDS_LOOK", result: UNKNOWN }, { name: "Chad", group: "STRONG" },
    ]);
    const answer = { resumeId: `resume-${made.ids[0]}`, decision: "SUITABLE", reason: "Showed me the marksheet, 8.4" };
    return { ...made, asha: made.ids[0], answer };
  };

  it("keeps the answer beside the result, which stays exactly as it was", async () => {
    const { runId, jobId, asha, answer } = await addClass();
    const saved = () => db.collection("runResults").find().sort({ studentId: 1 }).toArray();
    const before = await saved();
    expect(dataOf(await api.run(runId)).run.toSettle).toBe(2);
    // Someone in Needs a look can only be added with a reason, until an officer has settled it.
    expect(codeOf(await api.shortlist(jobId, asha))).toEqual([400, "INVALID"]);

    const { settled } = dataOf(await api.settle(runId, asha, answer));

    expect(settled).toMatchObject({ decision: "SUITABLE", reason: answer.reason, decidedBy: officer });
    expect(await saved()).toEqual(before);
    expect(dataOf(await api.run(runId)).run.toSettle).toBe(1);
    const all = dataOf(await api.results(runId, { group: "NEEDS_LOOK" }));
    expect(all.rows.map(({ name, settled }) => [name, settled?.decision ?? null])).toEqual([["Asha", "SUITABLE"], ["Bela", null]]);
    const queue = dataOf(await api.results(runId, { group: "NEEDS_LOOK", settled: "NO" }));
    expect([queue.total, queue.rows[0].name]).toEqual([1, "Bela"]);
    expect(dataOf(await api.result(runId, asha)).result).toMatchObject({ group: "NEEDS_LOOK", settled: { reason: answer.reason } });
    expect(dataOf(await api.shortlist(jobId, asha)).entry.overrideReason).toBeNull();

    dataOf(await api.settle(runId, asha, { ...answer, decision: "NOT_SUITABLE" }));
    expect(await db.collection("settlements").countDocuments()).toBe(1);
    dataOf(await api.unsettle(runId, asha));
    dataOf(await api.unsettle(runId, asha));
    expect(dataOf(await api.run(runId)).run.toSettle).toBe(2);
    const audits = await db.collection("auditLogs").find({ action: /SETTLED/ }).toArray();
    expect(audits.map(({ action, actorId }) => [action, actorId])).toEqual([
      ["RESULT_SETTLED", officer], ["RESULT_SETTLED", officer], ["RESULT_UNSETTLED", officer],
    ]);
  });

  it("finds the answer again in a later run, unless the checklist or the resume is another version", async () => {
    const { runId, jobId, asha, answer } = await addClass();
    dataOf(await api.settle(runId, asha, answer));
    const run = await db.collection("runs").findOne({ _id: runId as never });
    const result = await db.collection("runResults").findOne({ runId, studentId: asha });
    const addRun = async (id: string, checklistVersion: number, versionId: string) => {
      await db.collection("runs").insertOne({ ...run, _id: id as never, checklistVersion });
      await db.collection("runResults").insertOne({ ...result, _id: new ObjectId(), runId: id, versionId });
      return dataOf(await api.result(id, asha)).result.settled?.decision ?? null;
    };
    const checklist = await db.collection("checklists").findOne({ jobId });
    await db.collection("checklists").insertOne({ ...checklist, _id: "next" as never, version: 2 });

    expect(await addRun("same", 1, result!.versionId)).toBe("SUITABLE");
    expect(await addRun("new-resume", 1, "another")).toBeNull();
    expect(await addRun("new-checklist", 2, result!.versionId)).toBeNull();
    expect(dataOf(await api.run("same")).run.toSettle).toBe(0);
  });

  it("refuses wrong input, other groups, an unfinished run and anyone who is not an officer", async () => {
    const { runId, ids, asha, answer } = await addClass();
    for (const wrong of [{}, { ...answer, reason: " " }, { ...answer, decision: "STRONG" }, { ...answer, reason: "x".repeat(301) }]) {
      expect(codeOf(await api.settle(runId, asha, wrong))).toEqual([400, "INVALID"]);
    }
    expect(codeOf(await api.settle(runId, asha, { ...answer, resumeId: "older" }))).toEqual([409, "CONFLICT"]);
    expect(codeOf(await api.settle(runId, ids[2], { ...answer, resumeId: `resume-${ids[2]}` }))).toEqual([409, "CONFLICT"]);
    expect(codeOf(await api.settle(runId, "nobody", answer))).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(await api.settle("nothing", asha, answer))).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(await api.results(runId, { group: "NEEDS_LOOK", settled: "maybe" }))).toEqual([400, "INVALID"]);
    await db.collection("runs").updateOne({}, { $set: { status: "RUNNING" } });
    expect(codeOf(await api.settle(runId, asha, answer))).toEqual([409, "CONFLICT"]);
    signedIn.user = { id: asha, role: "STUDENT" };
    expect(codeOf(await api.settle(runId, asha, answer))).toEqual([403, "FORBIDDEN"]);
    expect(codeOf(await api.unsettle(runId, asha))).toEqual([403, "FORBIDDEN"]);
    expect(await db.collection("settlements").countDocuments()).toBe(0);
  });

  it("forgets the answer when the student deletes the account", async () => {
    const { runId, asha, answer } = await addClass();
    dataOf(await api.settle(runId, asha, answer));
    await db.collection("users").updateOne({ _id: new ObjectId(asha) }, { $set: { passwordHash: await hash("made-up-password", 4), sessionVersion: 0 } });
    await deleteAccount(asha, "made-up-password");
    expect(await db.collection("settlements").countDocuments()).toBe(0);
  });
});
