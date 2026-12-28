import { ObjectId, type Db, type Document } from "mongodb";
import * as results from "@/app/api/results/route";
import type { StudentJobResult } from "@/lib/services/studentResultService";
import { codeOf, dataOf, type Answer } from "../resumes/api";
import { request, signedIn } from "../resumes/session";
import { startTestDatabase } from "../testDatabase";

jest.mock("../../../lib/auth/session", () => ({
  getSession: async () => jest.requireActual("../resumes/session").signedIn,
}));

jest.setTimeout(60_000);

const ASHA = new ObjectId().toString();
const RAVI = new ObjectId().toString();
const now = new Date();

async function getResults(): Promise<Answer<{ results: StudentJobResult[] }>> {
  const response = await results.GET(request("/api/results"), { params: Promise.resolve({}) });
  return { status: response.status, body: await response.json() };
}

const item = (id: string, text: string) => ({
  id, kind: "MUST", core: false, text, skills: [], anyOf: false, acceptEquivalents: [], check: "NEEDS_READING", jdQuote: null,
});
const mark = (itemId: string, value: number, d = 0) => ({
  itemId, mark: value, chances: { a: 0, b: 0, c: 0, d, e: 0 }, basis: "AI", clear: false, proofItemId: value > 0.5 ? "entry-1" : null,
});

/** A full record, with everything a student must not see. */
const record = (runId: string, jobId: string, studentId: string, more: Document = {}) => ({
  runId, jobId, studentId, eligible: "ELIGIBLE", rules: [], resumes: [{ resume: { resumeId: "resume-secret" }, fit: 0.71, notes: ["HIDDEN_TEXT"] }],
  group: "GOOD", otherwise: "STRONG", position: 7, resumeId: "resume-secret", versionId: "v1", fit: 0.71, score: 64.25, confidence: 41.5,
  marks: [mark("python", 0.8), mark("docker", 0.35, 1)], notes: ["HIDDEN_TEXT", "MESSAGE_TO_READER"], ...more,
});

describe("a student's published results", () => {
  let db: Db;
  let stop: () => Promise<void>;

  beforeAll(async () => ({ db, stop } = await startTestDatabase()), 60_000);
  afterAll(() => stop());

  beforeEach(async () => {
    for (const { name } of await db.listCollections().toArray()) await db.collection(name).deleteMany({});
    signedIn.user = { id: ASHA, role: "STUDENT" };
    const insert = (name: string, records: Document[]) => db.collection(name).insertMany(records);
    await insert("companies", [{ _id: "acme" as never, name: "Acme", nameKey: "acme", notes: "Pays late", createdAt: now, updatedAt: now }]);
    await insert("jobs", ["ai", "sde"].map((id) => ({
      _id: id as never, companyId: "acme", title: `${id} intern`, role: "AI", fileId: "f", checklistVersion: 3, isOpen: true, createdAt: now, updatedAt: now,
    })));
    // The checklist changed after the run. The result is explained with the one it was measured by.
    await insert("checklists", ["ai", "sde"].flatMap((jobId) => [1, 3].map((version) => ({
      _id: `${jobId}-${version}` as never, jobId, version, revision: 1, isEdited: true, status: "APPROVED",
      items: version === 1 ? [item("python", "Python"), item("docker", "Docker")] : [item("rust", "Rust")],
      rules: [{ type: "MIN_CGPA", value: 8.5, blocking: true }], notCheckable: [], unfair: [], hasOrder: false, roleTags: [], jdText: "", source: "FORM",
      draftedBy: "AI", notes: [], form: null, schemaVersion: 1, approvedAt: now, approvedBy: "o", createdAt: now, updatedAt: now,
    }))));
    await insert("proofItems", [
      { _id: "entry-1" as never, resumeVersionId: "v1", itemKey: "p1", studentId: ASHA, title: "Canteen app", type: "PROJECT" },
      { _id: "entry-2" as never, resumeVersionId: "v2", itemKey: "p1", studentId: RAVI, title: "Ravi's private work", type: "PROJECT" },
    ]);
  });

  const addRun = (_id: string, jobId: string, isPublished: boolean, day = 1) =>
    db.collection("runs").insertOne({ _id: _id as never, jobId, checklistVersion: 1, status: "DONE", isPublished, createdAt: new Date(2026, 0, day) });

  it("shows the group in words, what was shown and what would help", async () => {
    await addRun("run-1", "ai", true);
    await db.collection("runResults").insertOne(record("run-1", "ai", ASHA));

    expect(dataOf(await getResults()).results).toEqual([
      {
        jobId: "ai", title: "ai intern", company: "Acme", outcome: "GOOD", notMet: [], missingFacts: [],
        shown: [{ text: "Python", where: "Canteen app" }],
        unclear: [{ help: "You listed it. Add where you used it.", items: ["Docker"] }],
      },
    ]);
  });

  it("never holds a number, a note, a resume or anyone else", async () => {
    await addRun("run-1", "ai", true);
    await addRun("run-2", "sde", true);
    await db.collection("runResults").insertMany([
      record("run-1", "ai", ASHA),
      record("run-1", "ai", RAVI, { marks: [{ ...mark("python", 0.8), proofItemId: "entry-2" }] }),
      record("run-2", "sde", ASHA, { group: "NEEDS_LOOK", marks: [{ ...mark("python", 0.8), proofItemId: "entry-2" }] }),
    ]);

    const raw = JSON.stringify((await getResults()).body);

    expect(raw).toContain("Canteen app");
    for (const secret of [
      "score", "position", "rank", "confidence", "fit", "mark", "chances", "otherwise", "notes", "HIDDEN", "MESSAGE", "NEEDS_LOOK", "suspicious",
      "64.25", "41.5", "0.71", "resume-secret", "run-1", "Ravi", RAVI, "Pays late", "students",
    ]) {
      expect(raw).not.toContain(secret);
    }
  });

  it("shows only published runs, and the newest one of each job", async () => {
    await addRun("older", "ai", true, 1);
    await addRun("newer", "ai", true, 2);
    await addRun("private", "ai", false, 3);
    await addRun("other", "sde", false);
    await db.collection("runResults").insertMany([
      record("older", "ai", ASHA, { group: "FEW" }),
      record("newer", "ai", ASHA, { group: "NOT_ELIGIBLE", marks: [], rules: [{ rule: "MIN_CGPA", result: "FAIL", blocking: true }] }),
      record("private", "ai", ASHA, { group: "STRONG" }),
      record("other", "sde", ASHA),
    ]);

    const found = dataOf(await getResults()).results;
    expect(found).toMatchObject([{ jobId: "ai", outcome: "NOT_ELIGIBLE", notMet: ["Needs CGPA 8.5 or more"], shown: [], unclear: [] }]);
  });

  it("is empty for another student, and refuses officers and visitors", async () => {
    await addRun("run-1", "ai", true);
    await db.collection("runResults").insertOne(record("run-1", "ai", ASHA));
    signedIn.user = { id: RAVI, role: "STUDENT" };
    expect(dataOf(await getResults()).results).toEqual([]);
    signedIn.user = { id: ASHA, role: "ADMIN" };
    expect(codeOf(await getResults())).toEqual([403, "FORBIDDEN"]);
    signedIn.user = null;
    expect(codeOf(await getResults())).toEqual([401, "UNAUTHENTICATED"]);
  });
});
