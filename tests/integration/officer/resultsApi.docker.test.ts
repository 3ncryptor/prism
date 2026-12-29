import { readFileSync } from "node:fs";
import { hash } from "bcryptjs";
import { ObjectId, type Db } from "mongodb";
import { after } from "next/server";
import { ensureIndexes } from "@/lib/db/indexes";
import { shortlistRepository } from "@/lib/db/repositories/shortlistRepository";
import { callRunner } from "@/lib/jobs/enqueue";
import { deleteAccount } from "@/lib/services/accountService";
import { getJobResults } from "@/lib/services/resultService";
import { getShortlist } from "@/lib/services/shortlistService";
import { startAiService } from "../aiService";
import { api as students, codeOf, dataOf } from "../resumes/api";
import { signedIn } from "../resumes/session";
import { startTestDatabase } from "../testDatabase";
import { officerApi as api } from "./api";
import { addMadeUpRun } from "./results";

jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("../../../lib/auth/session", () => ({
  getSession: async () => jest.requireActual("../resumes/session").signedIn,
}));

const FOLDER = "ai/evals/data/made/e4";
const JD = readFileSync(`${FOLDER}/jd-06-any-one-of.pdf`);
const RESUME = readFileSync(`${FOLDER}/resume-05-long.pdf`);
const COLLECTIONS = [
  "companies", "jobs", "checklists", "jobQueue", "files.files", "files.chunks", "auditLogs", "users",
  "resumes", "resumeVersions", "proofItems", "runs", "runResults", "shortlists", "rateLimits",
];

jest.setTimeout(60_000);

describe("results and the shortlist with the real AI service and MongoDB, AI off", () => {
  const originalEnv = { ...process.env };
  const cleanUp: (() => Promise<void>)[] = [];
  const officer = new ObjectId().toString();
  let db: Db;

  const signIn = (id: string, role: "ADMIN" | "STUDENT" = "ADMIN") => (signedIn.user = { id, role });
  const audits = async () => (await db.collection("auditLogs").find().toArray()).map(({ action }) => action);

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

  it("traces a mark to a line of the resume and the page it is on", async () => {
    const student = { name: "Asha Corvinda", role: "STUDENT", email: "asha@example.test", passwordHash: "x", createdAt: new Date(), updatedAt: new Date() };
    const studentId = (await db.collection("users").insertOne(student)).insertedId.toString();
    signIn(studentId, "STUDENT");
    const { resume } = dataOf(await students.upload(RESUME));
    signIn(officer);
    const company = dataOf(await api.addCompany("Acme")).company.id;
    const { id: jobId } = dataOf(await api.uploadJd(company, JD)).job;
    await callRunner();
    const draft = dataOf(await api.job(jobId)).checklist;
    // The skills of this resume, so that there is something to trace.
    const known = await db.collection("proofItems").find({ resumeId: resume.id, "skills.0": { $exists: true } }).toArray();
    const names: string[] = [...new Set(known.flatMap(({ skills }) => skills.map(({ name }: { name: string }) => name)))].slice(0, 6);
    const items = names.map((name) => ({ id: name.replace(/\W/g, "-"), kind: "MUST", core: false, text: name, skills: [name], anyOf: false, acceptEquivalents: [], check: "NAMED_SKILL" }));
    const saved = dataOf(await api.save(jobId, { version: draft.version, revision: draft.revision, items, rules: [] })).checklist;
    dataOf(await api.approve(jobId, { version: saved.version, revision: saved.revision }));
    const { run } = dataOf(await api.startRun(jobId));
    expect((await getJobResults(jobId)).shown).toBeNull();
    await callRunner();

    const { shown, group, page } = await getJobResults(jobId);
    expect(shown).toMatchObject({ id: run.id, stage: "DONE", usesAi: false });
    expect(page.rows).toMatchObject([{ studentId, name: "Asha Corvinda", group, position: 1, role: "SDE", isWaiting: false }]);
    expect(page.rows[0].proof).toBeTruthy();

    const { result } = dataOf(await api.result(run.id, studentId));
    expect(result.score).toBeNull();
    expect(result.resume).toEqual({ id: resume.id, role: "SDE", isInUse: true });
    expect(result.marks).toHaveLength(items.length);
    const quotes = result.marks.flatMap(({ proof }) => proof ?? []);
    expect(quotes.length).toBeGreaterThan(2);
    // Every quote is found, also those on the second page.
    expect(quotes.every(({ page: number }) => number === 1 || number === 2)).toBe(true);

    const file = dataOf(await api.openResume(resume.id));
    expect(file.bytes.equals(RESUME)).toBe(true);
    expect(file.headers.get("content-type")).toBe("application/pdf");
    expect(file.headers.get("content-disposition")).toMatch(/^inline; filename="[0-9a-f-]{36}\.pdf"$/);
    expect(await db.collection("auditLogs").countDocuments({ action: "RESUME_OPENED", targetId: resume.id })).toBe(1);

    signIn(studentId, "STUDENT");
    dataOf(await students.publish(resume.id, false));
    signIn(officer);
    expect(codeOf(await api.openResume(resume.id))).toEqual([404, "NOT_FOUND"]);
    const hidden = dataOf(await api.result(run.id, studentId)).result;
    expect(hidden.resume?.isInUse).toBe(false);
    expect(hidden.marks.flatMap(({ proof }) => proof?.page ?? [])).toEqual([]);
  });

  it("lists a group page by page, and finds a name in all of it", async () => {
    const many = Array.from({ length: 53 }, (_, n) => ({ name: `Student ${String(n + 1).padStart(2, "0")}`, group: "STRONG" as const }));
    const { runId, ids } = await addMadeUpRun(db, [...many, { name: "Out Side", group: "NOT_ELIGIBLE" }]);

    const first = dataOf(await api.results(runId, { group: "STRONG" }));
    expect(first).toMatchObject({ total: 53, nextCursor: "50" });
    expect(first.rows.map(({ studentId }) => studentId)).toEqual(ids.slice(0, 50));
    expect(first.rows[0]).toMatchObject({ position: 1, core: { used: 1, total: 1, unchecked: 0 }, confidence: "MEDIUM" });
    const second = dataOf(await api.results(runId, { group: "STRONG", cursor: "50" }));
    expect(second.rows.map(({ name }) => name)).toEqual(["Student 51", "Student 52", "Student 53"]);
    expect(second.nextCursor).toBeNull();

    expect(dataOf(await api.results(runId, { group: "STRONG", search: "dent 52" })).rows.map(({ name }) => name)).toEqual(["Student 52"]);
    expect(dataOf(await api.results(runId, { group: "STRONG", search: "(.*)" })).total).toBe(0);
    expect(dataOf(await api.results(runId, { group: "NOT_ELIGIBLE" })).rows).toMatchObject([{ failed: ["a CGPA of 8 or more"], core: null }]);
    expect(dataOf(await api.result(runId, ids[53])).result).toMatchObject({ marks: [], resume: null, question: null });

    for (const query of [{}, { group: "BEST" }, { group: "STRONG", cursor: "-1" }, { group: "STRONG", cursor: "x" }, { group: "STRONG", search: "x".repeat(101) }]) {
      expect(codeOf(await api.results(runId, query as Record<string, string>))).toEqual([400, "INVALID"]);
    }
    expect(codeOf(await api.results("nothing", { group: "STRONG" }))).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(await api.result(runId, "nobody"))).toEqual([404, "NOT_FOUND"]);
  });

  it("shows what is there while a run works, and keeps the earlier results when a new run fails", async () => {
    const { jobId, runId } = await addMadeUpRun(db, [{ name: "Asha", group: "GOOD", result: { position: null } }], { status: "RUNNING" });
    await db.collection("runResults").updateOne({ runId }, { $set: { "resumes.0.state": "WAITING" } });
    await db.collection("jobQueue").insertOne({ _id: "work", key: `run.match:${runId}`, type: "run.match", state: "RUNNING", stage: "RANKING", leaseUntil: new Date(Date.now() + 60_000), runAfter: new Date(), createdAt: new Date(), updatedAt: new Date(), payload: {}, progress: {}, attempts: 1, claim: 1, waitReason: null, error: null, restartAskedAt: null, finishedAt: null, slot: 1, studentId: null } as never);
    const early = await getJobResults(jobId);
    expect(early.shown).toMatchObject({ stage: "RANKING", reading: { total: 1, read: 0 } });
    expect(early.page.rows).toMatchObject([{ name: "Asha", isWaiting: true, position: null }]);
    expect(codeOf(await api.publish(runId, true))).toEqual([409, "CONFLICT"]);

    await db.collection("runs").updateOne({ _id: runId as never }, { $set: { status: "DONE", warnings: ["MANY_FLAGGED", "MARKS_CHANGED"] } });
    // The results are there. The resume that AI has not read waits for tomorrow's limit.
    const until = new Date(Date.now() + 3600_000);
    await db.collection("jobQueue").updateOne({}, { $set: { state: "WAITING", stage: "CATCHING_UP", waitReason: "QuotaReached", runAfter: until, leaseUntil: null } });
    expect((await getJobResults(jobId)).latest).toMatchObject({ stage: "DONE", reading: { read: 0 }, pause: { reason: "LIMIT", until } });
    expect((await getJobResults(jobId)).shown?.warnings).toEqual(["MANY_FLAGGED", "MARKS_CHANGED"]);
    await db.collection("runs").insertOne({ _id: "later" as never, jobId, checklistVersion: 1, status: "FAILED", isPublished: false, createdBy: "o", createdAt: new Date(Date.now() + 1000) });
    const after = await getJobResults(jobId);
    expect([after.latest?.id, after.shown?.id, after.page.total]).toEqual(["later", runId, 1]);
  });

  it("publishes one run of a job at a time", async () => {
    const { jobId, runId } = await addMadeUpRun(db, [{ name: "Asha", group: "STRONG" }]);
    await db.collection("runs").insertOne({ _id: "second" as never, jobId, checklistVersion: 1, status: "DONE", isPublished: false, createdBy: "o", createdAt: new Date() });
    const published = () => db.collection("runs").distinct("_id", { isPublished: true });

    expect(dataOf(await api.publish(runId, true)).run.isPublished).toBe(true);
    expect(dataOf(await api.publish("second", true)).run.isPublished).toBe(true);
    expect(await published()).toEqual(["second"]);
    dataOf(await api.publish("second", false));
    expect(await published()).toEqual([]);
    expect(await audits()).toEqual(["RUN_PUBLISHED", "RUN_PUBLISHED", "RUN_HIDDEN"]);

    await Promise.all([api.publish(runId, true), api.publish("second", true)]);
    expect(await published()).toHaveLength(1);
    expect(codeOf(await api.publish(runId, "yes"))).toEqual([400, "INVALID"]);
    expect(codeOf(await api.publish("nothing", true))).toEqual([404, "NOT_FOUND"]);
  });

  it("keeps a shortlist, and asks why when Prism did not call someone Strong or Good", async () => {
    const { jobId, ids } = await addMadeUpRun(db, [
      { name: "Asha", group: "STRONG" }, { name: "Bela", group: "PARTIAL" }, { name: "Chad", group: "NOT_ELIGIBLE" },
    ]);
    const [asha, bela, chad] = ids;
    expect(dataOf(await api.shortlist(jobId, asha)).entry).toEqual({ studentId: asha, note: "", overrideReason: null });
    for (const [id, reason] of [[bela, undefined], [bela, " "], [chad, undefined]]) {
      const answer = await api.shortlist(jobId, id!, { reason });
      expect(codeOf(answer)).toEqual([400, "INVALID"]);
      expect(JSON.stringify(answer.body)).toContain("in one line");
    }
    dataOf(await api.shortlist(jobId, bela, { reason: "Strong SQL" }));
    // A note can change without saying the reason again.
    expect(dataOf(await api.shortlist(jobId, bela, { note: "Call first" })).entry).toEqual({ studentId: bela, note: "Call first", overrideReason: "Strong SQL" });
    expect(codeOf(await api.shortlist(jobId, bela, { reason: "" }))).toEqual([400, "INVALID"]);
    expect(codeOf(await api.shortlist(jobId, asha, { note: "two\nlines" }))).toEqual([400, "INVALID"]);
    expect(codeOf(await api.shortlist(jobId, new ObjectId().toString()))).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(await api.shortlist("nothing", asha))).toEqual([404, "NOT_FOUND"]);

    await Promise.all([api.shortlist(jobId, asha, { note: "a" }), api.shortlist(jobId, asha, { note: "b" })]);
    expect(await db.collection("shortlists").countDocuments({ jobId })).toBe(2);
    expect(await db.collection("shortlists").findOne({ studentId: asha })).toMatchObject({ stage: null, stoppedBy: null, stageDates: {}, addedBy: officer });
    expect(dataOf(await api.job(jobId)).job.shortlisted).toBe(2);
    expect((await audits()).slice(0, 3)).toEqual(["SHORTLIST_ADDED", "SHORTLIST_OVERRIDDEN", "SHORTLIST_EDITED"]);

    dataOf(await api.unlist(jobId, asha));
    dataOf(await api.unlist(jobId, asha));
    expect((await getShortlist(jobId)).rows.map(({ name }) => name)).toEqual(["Bela"]);
  });

  it("warns about students who withdrew or were placed, and forgets a deleted account", async () => {
    const { jobId, ids } = await addMadeUpRun(db, [
      { name: "Asha", group: "GOOD", user: { availableForPlacement: false } }, { name: "Bela", group: "STRONG" }, { name: "Chad", group: "STRONG" },
    ]);
    for (const id of ids) dataOf(await api.shortlist(jobId, id));
    await shortlistRepository.save({ jobId: "other", studentId: ids[1] }, {}, officer);
    await db.collection("shortlists").updateOne({ jobId: "other" }, { $set: { stage: "ACCEPTED" } });

    const { rows, strong } = await getShortlist(jobId);
    expect(strong).toBe(2);
    expect(rows.map(({ name, warning }) => [name, warning])).toEqual([["Bela", "PLACED"], ["Chad", null], ["Asha", "WITHDREW"]]);

    await db.collection("users").updateOne({ _id: new ObjectId(ids[1]) }, { $set: { passwordHash: await hash("made-up-password", 4) } });
    await deleteAccount(ids[1], "made-up-password");
    expect(await db.collection("runResults").countDocuments({ studentId: ids[1] })).toBe(0);
    expect(await db.collection("shortlists").countDocuments({ studentId: ids[1] })).toBe(0);
  });

  it("exports the rows of the screen, with nothing a spreadsheet would run (ST11)", async () => {
    const { jobId, ids } = await addMadeUpRun(db, [{ name: "=1+1", group: "STRONG" }, { name: "Bela", group: "FEW" }]);
    expect(codeOf(await api.exportList(jobId))).toEqual([409, "CONFLICT"]);
    dataOf(await api.shortlist(jobId, ids[1], { reason: "@SUM(A1)" }));
    dataOf(await api.shortlist(jobId, ids[0], { note: "-2+3" }));

    const { bytes, headers } = dataOf(await api.exportList(jobId));
    expect(headers.get("content-disposition")).toBe('attachment; filename="acme-ai-engineer-intern-shortlist.csv"');
    const lines = bytes.toString("utf8").split("\r\n").slice(0, -1);
    expect(lines).toEqual([
      "\uFEFFStudent,Email,Group,Core,Confidence,Note,Why added",
      `'=1+1,${ids[0]}@college.example,Strong,1 of 1,Medium,'-2+3,`,
      `Bela,${ids[1]}@college.example,Few matches,1 of 1,Medium,,'@SUM(A1)`,
    ]);

    const print = await api.exportList(jobId, "print");
    expect([print.status, dataOf(print).headers.get("location")]).toEqual([303, `/admin/jobs/${jobId}/shortlist/print`]);
    expect(codeOf(await api.exportList(jobId, "xls"))).toEqual([400, "INVALID"]);
    expect((await audits()).filter((action) => action === "SHORTLIST_EXPORTED")).toHaveLength(2);
  });
});
