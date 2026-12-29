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

const facts = (cgpa: number) => ({ facts: { cgpa: { value: cgpa, source: "STUDENT" } } });

describe("why a job or a student ended as they did", () => {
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

  const listed = (id: string) => ({
    itemId: id, mark: 0.35, chances: { a: 0, b: 0, c: 0, d: 1, e: 0 }, basis: "AI", clear: true, proofItemId: null,
  });
  const addClass = () =>
    addMadeUpRun(db, [
      { name: "Asha", group: "GOOD", user: facts(9) },
      { name: "Bela", group: "NEEDS_LOOK", user: facts(9), result: { otherwise: "GOOD" } },
      { name: "Chad", group: "NOT_ELIGIBLE", user: facts(7.6) },
      { name: "Dev", group: "FEW", user: facts(9), result: { marks: [listed("react"), listed("docker")] } },
    ], { groups: {} });

  it("accounts for every student, and says what a change would do", async () => {
    const { jobId, runId, ids } = await addClass();
    const none = await db.collection("users").insertOne({ name: "Esha", role: "STUDENT", email: "e@college.example", createdAt: new Date() });

    const { why } = dataOf(await api.why(jobId));

    expect(why).toMatchObject({ runId, total: 5, eligible: 3, isOutdated: false, usesAi: true });
    expect(why.losses).toEqual({
      noResume: [none.insertedId.toString()], notMatched: [], byRule: [{ rule: "MIN_CGPA", students: [ids[2]] }], severalRules: [],
      needsLook: [ids[1]], tooLow: [ids[3]], good: [ids[0]],
    });
    expect(why.toSettle).toEqual([ids[1]]);
    expect(why.requirements.map(({ itemId, answers }) => [itemId, answers.USED, answers.LISTED])).toEqual([["react", 2, 1], ["docker", 0, 3]]);
    expect(why.changes?.items).toHaveLength(2);
    expect(Object.keys(why.names).sort()).toEqual([...ids, none.insertedId.toString()].sort());
    expect(why.note.at(-1)).toBe("Good matches for the job description: 1 of 3.");
  });

  it("counts a student whom only the cutoff shut out", async () => {
    const { jobId, ids } = await addClass();
    const resume = { _id: "r", studentId: ids[2], role: "AI", isPublished: true, activeVersionId: "v", hasHiddenText: false };
    await db.collection("resumes").insertOne(resume as never);
    await db.collection("resumeVersions").insertOne({ _id: "v", canSendToAi: true } as never);

    const { why } = dataOf(await api.why(jobId));

    expect(why.changes?.rules.map(({ rule, value, eligible }) => [rule, value, eligible])).toEqual([["MIN_CGPA", 7.5, 1], ["MIN_CGPA", 7, 1]]);
    expect(why.note[0]).toBe("At CGPA 8, 3 students can apply. At 7.5, 4 could.");
  });

  it("still shows the losses when the AI service is away", async () => {
    const { jobId, ids } = await addClass();
    process.env.AI_SERVICE_URL = "http://127.0.0.1:9";
    expect(dataOf(await api.why(jobId)).why).toMatchObject({ total: 4, changes: null });
    expect(dataOf(await api.student(ids[3]))).toMatchObject({ help: { proofs: null }, note: null });
  });

  it("shows one student in every job", async () => {
    const { jobId, ids } = await addClass();
    // Only the resume's own marks are recalculated, so they have to say the same as the result.
    const marks = [listed("react"), listed("docker")];
    await db.collection("runResults").updateOne({ studentId: ids[3] }, { $set: { "resumes.0.marks": marks } });

    const dev = dataOf(await api.student(ids[3]));

    expect(dev.student).toMatchObject({ name: "Dev", facts: { cgpa: 9 }, isAvailable: true });
    expect(dev.summary).toMatchObject({ jobs: 1, tooLow: 1, close: 0, good: 0, shortlisted: 0 });
    expect(dev.mainReason).toBe("LISTED_WITHOUT_PROOF");
    expect(dev.jobs[0]).toMatchObject({ jobId, company: "Acme", group: "FEW", missing: [{ text: "React", answer: "LISTED" }, { text: "Docker" }] });
    expect(dev.help.proofs?.map(({ label, jobIds }) => [label, jobIds])).toEqual([["React", [jobId]]]);
    expect(dev.note).toContain('"React"');

    const chad = dataOf(await api.student(ids[2]));
    expect(chad.summary.blocked).toEqual({ total: 1, byRule: [{ rule: "MIN_CGPA", jobs: 1 }] });
    expect(chad.help).toEqual({ proofs: [], cutoffs: [{ cgpa: 8, jobs: 1 }] });
  });

  it("shows a student with nothing yet, and says when a job has no run", async () => {
    const { insertedId } = await db.collection("users").insertOne({ name: "New", role: "STUDENT", email: "n@college.example", createdAt: new Date() });
    expect(dataOf(await api.student(insertedId.toString()))).toMatchObject({ mainReason: "NO_RESUME", jobs: [], note: null });
    const { jobId } = await addClass();
    await db.collection("runs").deleteMany({});
    expect(codeOf(await api.why(jobId))).toEqual([409, "CONFLICT"]);
  });

  it("refuses unknown records and anyone who is not an officer", async () => {
    const { jobId, ids } = await addClass();
    expect(codeOf(await api.why("nothing"))).toEqual([404, "NOT_FOUND"]);
    for (const id of ["nothing", new ObjectId().toString()]) expect(codeOf(await api.student(id))).toEqual([404, "NOT_FOUND"]);
    signedIn.user = { id: ids[0], role: "STUDENT" };
    expect(codeOf(await api.why(jobId))).toEqual([403, "FORBIDDEN"]);
    expect(codeOf(await api.student(ids[0]))).toEqual([403, "FORBIDDEN"]);
  });
});
