import { randomBytes } from "node:crypto";
import { ObjectId, type Db } from "mongodb";
import { startAiService } from "../aiService";
import { dataOf, type Answer } from "../resumes/api";
import { signedIn } from "../resumes/session";
import { startTestDatabase } from "../testDatabase";
import { officerApi as api } from "./api";

jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("../../../lib/auth/session", () => ({
  getSession: async () => jest.requireActual("../resumes/session").signedIn,
}));
jest.setTimeout(120_000);

const STUDENTS = 500;
const JOBS = 24;
const ITEMS = 8;
const LATER = 30; // results that came after publishing
const MAX_MS = 1_000;

/** A whole season on a local database: 500 students in 24 finished runs of 8 requirements. */
describe("the officer's screens with 500 students", () => {
  let db: Db;
  let stop: () => Promise<void>;
  let service: Awaited<ReturnType<typeof startAiService>>;

  beforeAll(async () => {
    ({ db, stop } = await startTestDatabase());
    process.env.AI_SERVICE_SECRET = randomBytes(32).toString("hex");
    service = await startAiService({ MONGODB_URI: process.env.MONGODB_URI!, AI_SERVICE_SECRET: process.env.AI_SERVICE_SECRET });
    process.env.AI_SERVICE_URL = service.url;
    signedIn.user = { id: new ObjectId().toString(), role: "ADMIN" };
    await addSeason(db);
  }, 120_000);
  afterAll(async () => {
    await service?.stop();
    await stop();
  });

  it("answers in under a second", async () => {
    const student = String((await db.collection("users").findOne({ name: "Student 003" }))!._id);
    const calls: Record<string, () => Promise<Answer<unknown>>> = {
      today: () => api.today(),
      why: () => api.why("job-0"),
      student: () => api.student(student),
      quality: () => api.quality(),
      "needs a look": () => api.results("run-0", { group: "NEEDS_LOOK", settled: "NO" }),
      "new results": () => api.newResults("run-0"),
    };
    for (const [name, call] of Object.entries(calls)) {
      const times: number[] = [];
      for (let turn = 0; turn < 5; turn += 1) {
        const start = performance.now();
        dataOf(await call());
        times.push(Math.round(performance.now() - start));
      }
      process.stdout.write(`${name}: ${times.join(", ")} ms\n`);
      expect([...times].sort((a, b) => a - b)[2]).toBeLessThan(MAX_MS);
    }

    const { why } = dataOf(await api.why("job-0"));
    const { byRule, ...lists } = why.losses;
    const all = [...Object.values(lists).flat(), ...byRule.flatMap(({ students }) => students)];
    expect([why.total, new Set(all).size, all.length]).toEqual([STUDENTS, STUDENTS, STUDENTS]);

    const waiting = dataOf(await api.newResults("run-0")).results;
    const start = performance.now();
    expect(dataOf(await api.accept("run-0", waiting.map(({ studentId, updatedAt }) => ({ studentId, updatedAt }))))).toEqual({ accepted: LATER, left: 0 });
    process.stdout.write(`accept ${LATER}: ${Math.round(performance.now() - start)} ms\n`);
  });
});

const numbers = (count: number) => Array.from({ length: count }, (_, index) => index);

async function addSeason(db: Db): Promise<void> {
  const now = new Date();
  const dates = { createdAt: now, updatedAt: now };
  const add = (name: string, records: object[]) => db.collection(name).insertMany(records as never[]);
  const students = numbers(STUDENTS).map((index) => ({ id: new ObjectId(), index, cgpa: 6 + (index % 40) / 10 }));
  const resumeOf = (index: number) => ({ resumeId: `resume-${index}`, versionId: `version-${index}`, role: "SDE", hasHiddenText: false, canSendToAi: true });

  await add("companies", [{ _id: "company", name: "Acme", nameKey: "acme", notes: "", ...dates }]);
  await add("users", students.map(({ id, index, cgpa }) => ({
    _id: id, name: `Student ${String(index).padStart(3, "0")}`, email: `${index}@college.example`, role: "STUDENT", passwordHash: "x",
    facts: { cgpa: { value: cgpa, source: "STUDENT" } }, ...dates,
  })));
  await add("resumes", students.map(({ id, index }) => ({
    _id: `resume-${index}`, studentId: id.toHexString(), role: "SDE", fileId: "f", fileName: "r.pdf", contentHash: "h", status: "READY", error: null,
    isPublished: true, activeVersionId: `version-${index}`, needsCheck: false, hasHiddenText: false, ...dates,
  })));
  await add("resumeVersions", students.map(({ index }) => ({ _id: `version-${index}`, resumeId: `resume-${index}`, contentHash: "h", pipelineVersion: 1, canSendToAi: true })));
  await add("proofItems", students.flatMap(({ id, index }) => numbers(8).map((position) => ({
    _id: `${index}-${position}`, studentId: id.toHexString(), resumeId: `resume-${index}`, resumeVersionId: `version-${index}`, itemKey: String(position), position,
    type: "PROJECT", title: "Project", text: "Built a page ".repeat(20), skills: [{ name: `skill${(index + position) % 12}`, use: "USED", quote: "Built a page" }], months: 2, hasOutcome: true,
  }))));

  const items = numbers(ITEMS).map((index) => ({
    id: `item${index}`, kind: index < 6 ? "MUST" : "NICE", core: index < 2, text: `Skill ${index}`, skills: [`skill${index}`], anyOf: false, acceptEquivalents: [], check: "NAMED_SKILL", jdQuote: null,
  }));
  for (const job of numbers(JOBS)) {
    const ids = { runId: `run-${job}`, jobId: `job-${job}` };
    await add("jobs", [{ _id: ids.jobId, companyId: "company", title: `Job ${job}`, role: "SDE", fileId: "f", checklistVersion: 1, isOpen: true, ...dates }]);
    await add("checklists", [{
      _id: `checklist-${job}`, jobId: ids.jobId, version: 1, revision: 0, isEdited: false, status: "APPROVED", items, rules: [{ type: "MIN_CGPA", value: 7, blocking: true }],
      notCheckable: [], unfair: [], hasOrder: false, roleTags: [], jdText: "x", source: "FORM", draftedBy: "AI", notes: [], form: null, schemaVersion: 1, approvedAt: now, approvedBy: "o", ...dates,
    }]);
    const results = students.map(({ id, index, cgpa }) => resultOf(ids, id.toHexString(), index, cgpa));
    const groups = Object.fromEntries([...Map.groupBy(results, ({ group }) => group)].map(([group, same]) => [group, same.length]));
    await add("runs", [{
      _id: ids.runId, jobId: ids.jobId, checklistVersion: 1, status: "DONE", isPublished: true, createdBy: "o", createdAt: now, finishedAt: now, usesAi: true, students: STUDENTS, groups,
      newResults: job === 0 ? LATER : 0, settings: { read: { unclearBelow: 0.6 }, groups: { strongCoreUsed: 0.5 }, confidence: { high: 75, medium: 40 } },
    }]);
    await add("runResults", results);
    if (job === 0) await add("runUpdates", results.filter(({ group }) => group !== "NOT_ELIGIBLE").slice(0, LATER).map((result) => ({ ...result, _id: new ObjectId(), updatedAt: now })));
  }

  function resultOf(ids: { runId: string; jobId: string }, studentId: string, index: number, cgpa: number) {
    const isOut = cgpa < 7;
    const marks = isOut ? [] : numbers(ITEMS).map((item) => {
      const answer = (["b", "d", "e"] as const)[(index + item) % 3];
      return { itemId: `item${item}`, mark: { b: 0.8, d: 0.35, e: 0 }[answer], chances: { a: 0, b: 0, c: 0, d: 0, e: 0, [answer]: 1 }, basis: "AI", clear: true, proofItemId: answer === "e" ? null : `${index}-${item}` };
    });
    const group = isOut ? "NOT_ELIGIBLE" : ["GOOD", "PARTIAL", "FEW", "NEEDS_LOOK"][index % 4];
    const resume = resumeOf(index);
    const chosen = isOut ? { resumeId: null, versionId: null, fit: null, score: null, confidence: null } : { resumeId: resume.resumeId, versionId: resume.versionId, fit: index / 500, score: 50, confidence: 80 };
    return {
      ...ids, studentId, group, otherwise: null, position: isOut ? null : index + 1, eligible: isOut ? "NOT_ELIGIBLE" : "ELIGIBLE",
      rules: [{ rule: "MIN_CGPA", result: isOut ? "FAIL" : "PASS", blocking: true }],
      resumes: isOut ? [] : [{ resume, fit: index / 500, state: "READ", marks, notes: [] }], marks, notes: [], ...chosen, ...dates,
    };
  }
}
