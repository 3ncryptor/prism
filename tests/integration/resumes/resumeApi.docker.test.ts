import { readFileSync } from "node:fs";
import { ObjectId, type Db } from "mongodb";
import { after } from "next/server";
import { callRunner } from "@/lib/jobs/enqueue";
import { startAiService } from "../aiService";
import { startTestDatabase } from "../testDatabase";
import { api, codeOf, dataOf } from "./api";
import { signedIn } from "./session";

jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("../../../lib/auth/session", () => ({ getSession: async () => jest.requireActual("./session").signedIn }));

const SINGLE = readFileSync("ai/tests/fixtures/resumes/single.pdf");
const TABLE = readFileSync("ai/tests/fixtures/resumes/table.pdf");
const LATEX = readFileSync("ai/tests/fixtures/resumes/latex.pdf");
const SCAN = Buffer.from("%PDF-1.7 nothing to read here");
const EVERYTHING = ["resumes", "resumeVersions", "proofItems", "verdicts", "resumeReports", "jobQueue", "files.files", "files.chunks"];

jest.setTimeout(60_000);

describe("resume API with the real AI service and MongoDB", () => {
  const originalEnv = { ...process.env };
  const cleanUp: (() => Promise<void>)[] = [];
  let db: Db;
  let student: string;
  let other: string;

  const addStudent = async (name: string) => {
    const { insertedId } = await db.collection("users").insertOne({ name, role: "STUDENT", email: `${new ObjectId()}@example.test` });
    return insertedId.toString();
  };
  const signIn = (id: string) => (signedIn.user = { id, role: "STUDENT" });
  const count = (name: string, filter = {}) => db.collection(name).countDocuments(filter);
  /** Uploads and reads a resume. Returns its ID. */
  const addReady = async (data: Uint8Array = SINGLE, role = "SDE") => {
    const { resume } = dataOf(await api.upload(data, role));
    await callRunner();
    return resume.id;
  };

  beforeAll(async () => {
    const database = await startTestDatabase();
    db = database.db;
    cleanUp.push(database.stop);
    const settings = { MONGODB_URI: database.uri, AI_SERVICE_SECRET: "a".repeat(32) };
    const service = await startAiService(settings);
    cleanUp.push(service.stop);
    Object.assign(process.env, settings, { AI_SERVICE_URL: service.url });
  }, 120_000);

  afterAll(async () => {
    for (const stop of cleanUp.reverse()) await stop();
    process.env = originalEnv;
  }, 30_000);

  beforeEach(async () => {
    for (const name of [...EVERYTHING, "users", "rateLimits"]) await db.collection(name).deleteMany({});
    student = await addStudent("Asha Verma");
    other = await addStudent("Ravi Nair");
    signIn(student);
    jest.mocked(after).mockClear();
  });

  it("takes a resume from upload to what Prism read", async () => {
    const uploaded = await api.upload(SINGLE);
    expect(uploaded.status).toBe(202);
    const { resume, isNew } = dataOf(uploaded);
    expect(isNew).toBe(true);
    expect(resume).toMatchObject({ role: "SDE", fileName: "asha_verma.pdf", status: "UPLOADED", error: null, isPublished: false });
    expect(resume).not.toHaveProperty("studentId");
    expect(dataOf(await api.get(resume.id)).reading).toBeNull();

    // What `after()` does once the response is sent.
    await (jest.mocked(after).mock.calls[0][0] as () => Promise<void>)();

    const { resume: ready, reading } = dataOf(await api.get(resume.id));
    expect(ready).toMatchObject({ status: "READY", isPublished: true, needsCheck: false, hasHiddenText: false });
    expect(reading?.items).toHaveLength(10);
    expect(reading?.items.map(({ title }) => title)).toContain("Canteen Orders");
    expect(JSON.stringify(reading)).not.toMatch(/Asha|Verma|vector|isPublished/);
    const { shown, listed, learning } = reading!.skills;
    expect(shown.find(({ name }) => name === "react")).toEqual({ name: "react", label: "React", provenBy: ["Canteen Orders"] });
    expect(learning).toEqual([{ name: "kubernetes", label: "Kubernetes" }]);
    expect(dataOf(await api.list()).resumes).toMatchObject([{ id: resume.id, status: "READY", skillsWithoutProof: listed.length }]);
    expect(listed.length).toBeGreaterThan(0);
  });

  it("shows the review of a resume to its student, and says why there is none", async () => {
    const id = await addReady();
    // No model answers in these tests, so reading ended without a review.
    const missing = dataOf(await api.review(id)).review;
    expect(missing?.review).toEqual({ state: "MISSING", error: null });
    expect(missing?.toShow.length).toBeGreaterThan(0);

    expect((await api.askForReview(id)).status).toBe(202);
    expect(dataOf(await api.review(id)).review?.review).toEqual({ state: "WORKING" });
    await callRunner();
    expect(dataOf(await api.review(id)).review?.review).toEqual({ state: "MISSING", error: "Reviews are switched off right now." });

    const point = { kind: "NO_RESULT", entry: "x", quote: "q", problem: "p", fix: "f", example: "" };
    const saved = { state: "READY", prompt: "resume_review.v1", messageToReader: false, points: [point], strengths: [] };
    await db.collection("resumeVersions").updateOne({ resumeId: id }, { $set: { review: saved } });
    expect(dataOf(await api.review(id)).review?.review).toMatchObject({ state: "READY", points: [point] });
    expect(dataOf(await api.list()).resumes).toMatchObject([{ linesToFix: 1 }]);

    signIn(other);
    expect(codeOf(await api.review(id))).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(await api.askForReview(id))).toEqual([404, "NOT_FOUND"]);
    expect((await api.file(id)).status).toBe(404);
    signIn(student);
    expect(Buffer.from(await (await api.file(id)).arrayBuffer()).equals(SINGLE)).toBe(true);
  });

  it("gives the same resume for the same file and role, also when sent twice at once", async () => {
    const answers = await Promise.all([api.upload(SINGLE), api.upload(SINGLE)]);
    const again = await api.upload(SINGLE);

    expect(answers.map(({ status }) => status).sort()).toEqual([200, 202]);
    const ids = [...answers, again].map((answer) => dataOf(answer).resume.id);
    expect(new Set(ids).size).toBe(1);
    expect(await count("files.files")).toBe(1);
    expect(await count("jobQueue")).toBe(1);

    expect(dataOf(await api.upload(SINGLE, "AI")).resume.id).not.toBe(ids[0]);
  });

  it("reads the same file again when the first reading failed", async () => {
    const { id } = dataOf(await api.upload(SINGLE)).resume;
    const error = { code: "BROKEN", message: "The file could not be read.", canRetry: false };
    await db.collection<{ _id: string }>("resumes").updateOne({ _id: id }, { $set: { status: "FAILED", error } });
    await db.collection("jobQueue").updateMany({}, { $set: { state: "FAILED" } });

    const again = await api.upload(SINGLE);
    expect(dataOf(again)).toMatchObject({ isNew: false, resume: { id, status: "UPLOADED", error: null } });
    await callRunner();

    expect(dataOf(await api.get(id)).resume.status).toBe("READY");
    expect(await count("files.files")).toBe(1);
  });

  it("refuses bad uploads, keeps nothing and does not count them", async () => {
    const tooBig = Buffer.concat([Buffer.from("%PDF-1.7"), Buffer.alloc(5_000_000)]);
    for (let round = 0; round < 3; round += 1) {
      expect(codeOf(await api.upload(Buffer.from("PK a zip file")))).toEqual([400, "INVALID"]);
      expect(codeOf(await api.upload(tooBig))).toEqual([400, "INVALID"]);
      expect(codeOf(await api.upload(null))).toEqual([400, "INVALID"]);
      expect(codeOf(await api.upload(SINGLE, "CHEF"))).toEqual([400, "INVALID"]);
    }
    for (const name of EVERYTHING) expect(await count(name)).toBe(0);
    expect((await api.upload(SINGLE)).status).toBe(202);
  });

  it("allows two waiting uploads, and nine a day", async () => {
    const file = (n: number) => Buffer.concat([SCAN, Buffer.from(` ${n}`)]);
    await api.upload(file(1));
    await api.upload(file(2));
    expect(codeOf(await api.upload(file(3)))).toEqual([429, "RATE_LIMITED"]);
    expect(await count("files.files")).toBe(2);

    for (let n = 3; n <= 9; n += 1) {
      await db.collection("jobQueue").updateMany({}, { $set: { state: "DONE" } });
      expect((await api.upload(file(n))).status).toBe(202);
    }
    await db.collection("jobQueue").updateMany({}, { $set: { state: "DONE" } });
    expect(codeOf(await api.upload(file(10)))).toEqual([429, "RATE_LIMITED"]);
    signIn(other);
    expect((await api.upload(file(10))).status).toBe(202);
  });

  it("publishes one resume per role, in step with its entries", async () => {
    const first = await addReady(SINGLE);
    const second = await addReady(TABLE);
    const forAi = await addReady(LATEX, "AI");
    const published = () => db.collection("proofItems").distinct("resumeId", { isPublished: true });

    for (const id of [first, forAi, second]) await api.publish(id, true);
    expect((await published()).sort()).toEqual([forAi, second].sort());
    const shown = dataOf(await api.list()).resumes.filter(({ isPublished }) => isPublished);
    expect(shown.map(({ id }) => id).sort()).toEqual([forAi, second].sort());

    expect(dataOf(await api.publish(second, false)).resume.isPublished).toBe(false);
    expect(await published()).toEqual([forAi]);
    expect(codeOf(await api.publish(first, "yes"))).toEqual([400, "INVALID"]);
  });

  it("ends with one published resume when two are published at once", async () => {
    const ids = [await addReady(SINGLE), await addReady(TABLE)];

    for (let round = 0; round < 5; round += 1) {
      const answers = await Promise.all(ids.map((id) => api.publish(id, true)));
      expect(answers.map(({ status }) => status)).toEqual([200, 200]);
      const resumes = await db.collection("resumes").find({ isPublished: true }).toArray();
      expect(resumes).toHaveLength(1);
      expect(await db.collection("proofItems").distinct("resumeId", { isPublished: true })).toEqual([resumes[0]._id]);
      await api.publish(String(resumes[0]._id), false);
    }
  });

  it("deletes everything made from a resume, and nothing else", async () => {
    const kept = await addReady(TABLE, "AI");
    // Matching the student's resumes to open jobs belongs to the student, not to one resume.
    const left = (name: string) => count(name, name === "jobQueue" ? { type: { $ne: "matches.update" } } : {});
    const before = Object.fromEntries(await Promise.all(EVERYTHING.map(async (name) => [name, await left(name)])));
    const id = await addReady(SINGLE);
    await api.publish(id, true);
    await api.report(id, { itemKey: null, message: "One project is missing" });
    await db.collection("verdicts").insertOne({ cacheKey: "k", resumeId: id });

    expect(dataOf(await api.remove(id))).toEqual({ id });

    for (const name of EVERYTHING) expect([name, await left(name)]).toEqual([name, before[name]]);
    expect(codeOf(await api.remove(id))).toEqual([404, "NOT_FOUND"]);
    expect(dataOf(await api.get(kept)).reading).not.toBeNull();
  });

  it("deletes a resume that is still waiting, and the runner does not bring it back", async () => {
    const { resume } = dataOf(await api.upload(SINGLE));
    await api.remove(resume.id);
    await callRunner();
    for (const name of EVERYTHING) expect(await count(name)).toBe(0);
  });

  it("shows why a file failed, and does not offer another try for it", async () => {
    const id = await addReady(SCAN);

    const { resume, reading } = dataOf(await api.get(id));

    expect(reading).toBeNull();
    expect(resume).toMatchObject({ status: "FAILED", error: { code: "BROKEN", canRetry: false } });
    expect(resume.error?.message).toMatch(/Export it again/);
    expect(codeOf(await api.retry(id))).toEqual([409, "CONFLICT"]);
    expect(codeOf(await api.publish(id, true))).toEqual([409, "CONFLICT"]);
    expect(codeOf(await api.report(id, { itemKey: null, message: "x" }))).toEqual([409, "CONFLICT"]);
  });

  it("shows a job that gave up as failed, and a retry finishes it", async () => {
    const { resume } = dataOf(await api.upload(SINGLE));
    expect(codeOf(await api.retry(resume.id))).toEqual([409, "CONFLICT"]);
    await db.collection("resumes").updateOne({}, { $set: { status: "INDEXING" } });
    const error = { code: "STOPPED", message: "This work stopped several times without an answer" };
    await db.collection("jobQueue").updateOne({}, { $set: { state: "FAILED", error } });

    expect(dataOf(await api.list()).resumes[0]).toMatchObject({ status: "FAILED", error: { ...error, canRetry: true } });
    const retried = await api.retry(resume.id);
    expect(retried.status).toBe(202);
    expect(dataOf(retried).resume).toMatchObject({ status: "UPLOADED", error: null });
    await callRunner();

    expect(dataOf(await api.get(resume.id)).resume.status).toBe("READY");
    expect(await count("resumeVersions")).toBe(1);
  });

  it("makes a lost job again when anyone opens their resumes", async () => {
    const { resume } = dataOf(await api.upload(SINGLE));
    await db.collection("jobQueue").deleteMany({});
    signIn(other);
    jest.mocked(after).mockClear();

    expect(dataOf(await api.list()).resumes).toEqual([]);

    expect(after).toHaveBeenCalledTimes(1);
    await callRunner();
    signIn(student);
    expect(dataOf(await api.get(resume.id)).resume.status).toBe("READY");
  });

  it("saves a report about an entry that exists", async () => {
    const id = await addReady();

    expect((await api.report(id, { itemKey: "project-1", message: " It was a team project " })).status).toBe(201);
    expect(await db.collection("resumeReports").findOne()).toMatchObject({
      resumeId: id,
      studentId: student,
      itemKey: "project-1",
      message: "It was a team project",
    });
    expect(codeOf(await api.report(id, { itemKey: "project-99", message: "x" }))).toEqual([400, "INVALID"]);
    expect(codeOf(await api.report(id, { itemKey: null, message: " " }))).toEqual([400, "INVALID"]);
  });

  it("treats another student's resume as if it did not exist, on every route", async () => {
    const id = await addReady();
    await api.publish(id, true);
    const before = await db.collection("resumes").findOne();
    const routes = [
      () => api.get(id),
      () => api.remove(id),
      () => api.publish(id, false),
      () => api.retry(id),
      () => api.report(id, { itemKey: null, message: "x" }),
    ];

    signIn(other);
    for (const call of routes) expect(codeOf(await call())).toEqual([404, "NOT_FOUND"]);
    expect(dataOf(await api.list()).resumes).toEqual([]);
    signedIn.user = { id: student, role: "ADMIN" };
    for (const call of [...routes, api.list]) expect(codeOf(await call())).toEqual([403, "FORBIDDEN"]);
    signedIn.user = null;
    for (const call of [...routes, api.list]) expect(codeOf(await call())).toEqual([401, "UNAUTHENTICATED"]);

    expect(await db.collection("resumes").findOne()).toEqual(before);
    expect(await count("files.files")).toBe(1);
  });
});
