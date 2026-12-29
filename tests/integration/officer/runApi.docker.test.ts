import { readFileSync } from "node:fs";
import { ObjectId, type Db } from "mongodb";
import { after } from "next/server";
import { ensureIndexes } from "@/lib/db/indexes";
import { runRepository } from "@/lib/db/repositories/runRepository";
import { callRunner } from "@/lib/jobs/enqueue";
import type { ChecklistItem } from "@/lib/schemas/checklist";
import { setJobOpen } from "@/lib/services/openJobService";
import { startAiService } from "../aiService";
import { api as students, codeOf, dataOf } from "../resumes/api";
import { signedIn } from "../resumes/session";
import { startTestDatabase } from "../testDatabase";
import { officerApi as api } from "./api";

jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("../../../lib/auth/session", () => ({
  getSession: async () => jest.requireActual("../resumes/session").signedIn,
}));

const FOLDER = "ai/evals/data/made/e4";
const JD = readFileSync(`${FOLDER}/jd-06-any-one-of.pdf`);
const RESUMES = ["resume-01-single.pdf", "resume-07-single.pdf"].map((name) => readFileSync(`${FOLDER}/${name}`));
const COLLECTIONS = [
  "companies", "jobs", "checklists", "jobQueue", "files.files", "files.chunks", "auditLogs", "users",
  "resumes", "resumeVersions", "proofItems", "runs", "runResults", "runUpdates", "rateLimits",
];

jest.setTimeout(60_000);

/** The JD's own words are kept by the server, not sent back. */
function toInput(item: ChecklistItem) {
  const { id, kind, core, text, skills, anyOf, acceptEquivalents, check } = item;
  return { id, kind, core, text, skills, anyOf, acceptEquivalents, check };
}

describe("matching students with the real AI service and MongoDB, AI off", () => {
  const originalEnv = { ...process.env };
  const cleanUp: (() => Promise<void>)[] = [];
  const officer = new ObjectId().toString();
  let db: Db;

  const signIn = (id: string, role: "ADMIN" | "STUDENT" = "ADMIN") => (signedIn.user = { id, role });
  const addStudent = async (name: string, resume?: Uint8Array) => {
    const user = { name, role: "STUDENT", email: `${name}@example.test`.replace(" ", "."), passwordHash: "x" };
    const id = (await db.collection("users").insertOne(user)).insertedId.toString();
    signIn(id, "STUDENT");
    if (resume) dataOf(await students.upload(resume));
    signIn(officer);
    return id;
  };
  const addJob = async (isApproved = true) => {
    const company = dataOf(await api.addCompany(`Company ${new ObjectId()}`)).company.id;
    const { id } = dataOf(await api.uploadJd(company, JD)).job;
    await callRunner();
    // No rule in the JD should shut out these students.
    const { version, revision, items } = dataOf(await api.job(id)).checklist;
    const saved = dataOf(await api.save(id, { version, revision, items: items.map(toInput), rules: [] })).checklist;
    if (isApproved) dataOf(await api.approve(id, { version: saved.version, revision: saved.revision }));
    return id;
  };

  beforeAll(async () => {
    const database = await startTestDatabase();
    db = database.db;
    cleanUp.push(database.stop);
    await ensureIndexes(db);
    const settings = { MONGODB_URI: database.uri, AI_SERVICE_SECRET: "a".repeat(32), AI_MODE: "off", GEMINI_API_KEY: "" };
    const service = await startAiService(settings);
    cleanUp.push(service.stop);
    Object.assign(process.env, settings, { AI_SERVICE_URL: service.url });
  }, 120_000);

  afterAll(async () => {
    for (const stop of cleanUp.reverse()) await stop();
    process.env = originalEnv;
  }, 30_000);

  beforeEach(async () => {
    for (const name of COLLECTIONS) await db.collection(name).deleteMany({});
    signIn(officer);
    jest.mocked(after).mockClear();
  });

  it("matches everyone once, however often it is asked for", async () => {
    const ids = [await addStudent("Asha Verma", RESUMES[0]), await addStudent("Ravi Nair", RESUMES[1])];
    await addStudent("No Resume");
    const jobId = await addJob();

    const answers = await Promise.all([api.startRun(jobId), api.startRun(jobId)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([202, 409]);
    const { run } = dataOf(answers.find(({ status }) => status === 202)!);
    expect(run).toMatchObject({ jobId, stage: "STARTING", usesAi: null, isPublished: false, pause: null });

    await callRunner();

    const done = dataOf(await api.run(run.id)).run;
    expect(done).toMatchObject({ stage: "DONE", usesAi: false, students: 2, withoutResume: 1, error: null });
    expect(done.reading).toEqual({ total: 0, read: 0, notRead: 0 });
    const results = await db.collection("runResults").find({ runId: run.id }).toArray();
    expect(results.map(({ studentId }) => studentId).sort()).toEqual([...ids].sort());
    expect(results.every(({ position }) => position > 0)).toBe(true);
    expect(await db.collection("auditLogs").countDocuments({ action: "RUN_STARTED", targetId: run.id })).toBe(1);

    // A second run may follow the first.
    expect((await api.startRun(jobId)).status).toBe(202);
  });

  it("takes in a resume that comes later, unless the job is closed or its results are published", async () => {
    await addStudent("Asha Verma", RESUMES[0]);
    const jobId = await addJob();
    const { run } = dataOf(await api.startRun(jobId));
    await callRunner();
    const matched = () => db.collection("runResults").distinct("studentId", { runId: run.id });

    const ravi = await addStudent("Ravi Nair", RESUMES[1]);
    await callRunner();
    expect(await matched()).toContain(ravi);
    expect(dataOf(await api.run(run.id)).run).toMatchObject({ stage: "DONE", students: 2 });

    await db.collection("runs").updateOne({}, { $set: { isPublished: true } });
    const meera = await addStudent("Meera Iyer", RESUMES[1]);
    await callRunner();
    expect(await matched()).toHaveLength(2);
    expect(await db.collection("runUpdates").distinct("studentId", { runId: run.id })).toEqual([meera]);

    await db.collection("runs").updateOne({}, { $set: { isPublished: false } });
    await setJobOpen(jobId, false, officer);
    const kabir = await addStudent("Kabir Sen", RESUMES[1]);
    await callRunner();
    expect(await matched()).toHaveLength(2);
    await setJobOpen(jobId, true, officer);
    await callRunner();
    expect(await matched()).toEqual(expect.arrayContaining([meera, kabir]));
  });

  it("lets an officer accept later results into a published run, and nobody else", async () => {
    const asha = await addStudent("Asha Verma", RESUMES[0]);
    const jobId = await addJob();
    const { run } = dataOf(await api.startRun(jobId));
    await callRunner();
    expect(dataOf(await api.newResults(run.id)).results).toEqual([]);
    dataOf(await api.publish(run.id, true));
    const ravi = await addStudent("Ravi Nair", RESUMES[1]);
    const meera = await addStudent("Meera Iyer", RESUMES[1]);
    await callRunner();

    expect(dataOf(await api.run(run.id)).run).toMatchObject({ newResults: 2, students: 1 });
    const { results: waiting } = dataOf(await api.newResults(run.id));
    expect(waiting.map(({ name, before }) => [name, before])).toEqual([["Ravi Nair", null], ["Meera Iyer", null]]);
    expect(waiting[0]).not.toHaveProperty("position");

    const seen = waiting.map(({ studentId, updatedAt }) => ({ studentId, updatedAt }));
    expect(codeOf(await api.accept(run.id, [{ ...seen[0], updatedAt: "2020-01-01T00:00:00.000Z" }]))).toEqual([409, "CONFLICT"]);
    for (const wrong of [[], undefined, [{ studentId: "x", updatedAt: seen[0].updatedAt }], [seen[0], seen[0]]]) {
      expect(codeOf(await api.accept(run.id, wrong))).toEqual([400, "INVALID"]);
    }
    expect(codeOf(await api.accept("nothing", seen))).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(await api.newResults("nothing"))).toEqual([404, "NOT_FOUND"]);
    signIn(asha, "STUDENT");
    expect(codeOf(await api.accept(run.id, seen))).toEqual([403, "FORBIDDEN"]);
    expect(codeOf(await api.newResults(run.id))).toEqual([403, "FORBIDDEN"]);
    signIn(officer);

    expect(dataOf(await api.accept(run.id, seen.slice(0, 1)))).toEqual({ accepted: 1, left: 1 });
    const after = dataOf(await api.run(run.id)).run;
    expect(after).toMatchObject({ newResults: 1, students: 2, isPublished: true });
    expect(Object.values(after.groups ?? {}).reduce((sum, count) => sum + count, 0)).toBe(2);
    const places = await db.collection("runResults").find({ runId: run.id }).sort({ position: 1 }).toArray();
    expect(places.map(({ position }) => position)).toEqual([1, 2]);
    expect(places.map(({ studentId }) => studentId).sort()).toEqual([asha, ravi].sort());
    expect(await db.collection("auditLogs").countDocuments({ action: "RESULTS_ACCEPTED", actorId: officer, targetId: run.id })).toBe(1);

    // Meera stops using her resume, so the result made from it must not join.
    const resume = await db.collection("resumes").findOne({ studentId: meera });
    signIn(meera, "STUDENT");
    dataOf(await students.publish(String(resume!._id), false));
    signIn(officer);
    expect(dataOf(await api.run(run.id)).run.newResults).toBe(0);
    expect(codeOf(await api.accept(run.id, seen.slice(1)))).toEqual([409, "CONFLICT"]);
  });

  it("needs an approved checklist, an officer and a job that exists", async () => {
    const jobId = await addJob(false);
    expect(codeOf(await api.startRun(jobId))).toEqual([409, "CONFLICT"]);
    expect(codeOf(await api.startRun("nothing"))).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(await api.run("nothing"))).toEqual([404, "NOT_FOUND"]);
    signIn(new ObjectId().toString(), "STUDENT");
    expect(codeOf(await api.startRun(jobId))).toEqual([403, "FORBIDDEN"]);
    expect(codeOf(await api.run("nothing"))).toEqual([403, "FORBIDDEN"]);
  });

  it("says why it failed, and lets the officer start again", async () => {
    const jobId = await addJob();
    const { run } = dataOf(await api.startRun(jobId));
    await callRunner();
    expect(dataOf(await api.run(run.id)).run).toMatchObject({ stage: "FAILED", error: "No student has a resume in use yet" });

    // As after a runner that died three times: the queue gave up and nobody told the run.
    const second = dataOf(await api.startRun(jobId)).run;
    const error = { code: "STOPPED", message: "This work stopped several times" };
    await db.collection("jobQueue").updateOne({ key: `run.match:${second.id}` }, { $set: { state: "FAILED", error } });
    expect((await api.startRun(jobId)).status).toBe(202);
    expect(dataOf(await api.run(second.id)).run).toMatchObject({ stage: "FAILED", error: error.message });
  });

  it("forgets a student who deletes the account, also while a run is at work", async () => {
    await db.collection("runs").insertMany([
      { _id: "done" as never, jobId: "a", status: "DONE", students: 2 },
      { _id: "busy" as never, jobId: "b", status: "RUNNING", students: 2 },
    ]);
    await db.collection("runResults").insertMany(["done", "busy"].flatMap((runId) => ["s1", "s2"].map((studentId) => ({ runId, studentId }))));

    await runRepository.removeStudent("s1");

    expect(await db.collection("runResults").distinct("studentId")).toEqual(["s2"]);
    const counts = await db.collection("runs").find().sort({ jobId: 1 }).toArray();
    expect(counts.map(({ students: count }) => count)).toEqual([2, 1]);
  });
});
