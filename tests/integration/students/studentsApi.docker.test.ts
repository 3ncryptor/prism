import bcrypt from "bcryptjs";
import { ObjectId, type Db } from "mongodb";
import * as open from "@/app/api/admin/jobs/[id]/open/route";
import * as exportRoute from "@/app/api/admin/students/export/route";
import * as students from "@/app/api/admin/students/route";
import * as publish from "@/app/api/resumes/[id]/publish/route";
import type { Result } from "@/lib/http/result";
import { deleteAccount } from "@/lib/services/accountService";
import type { StudentList } from "@/lib/services/studentListService";
import { codeOf, dataOf, type Answer } from "../resumes/api";
import { json, request, signedIn } from "../resumes/session";
import { startTestDatabase } from "../testDatabase";

jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("../../../lib/auth/session", () => ({
  getSession: async () => jest.requireActual("../resumes/session").signedIn,
}));

jest.setTimeout(60_000);

type Handler<P> = (request: Request, context: { params: Promise<P> }) => Promise<Response>;

async function call<T, P = Record<string, never>>(handler: Handler<P>, path: string, params: P, init?: RequestInit): Promise<Answer<T>> {
  const response = await handler(request(path, init), { params: Promise.resolve(params) });
  return { status: response.status, body: (await response.json()) as Result<T> };
}

const list = (query = "") => call<StudentList>(students.GET, `/api/admin/students?${query}`, {});
const names = async (query = "") => dataOf(await list(query)).students.map(({ name }) => name);
const setOpen = (id: string, isOpen: unknown) => call(open.POST, `/api/admin/jobs/${id}/open`, { id }, json("POST", { isOpen }));

interface Person {
  name: string;
  cgpa?: number;
  branch?: string;
  resumes?: { role: string; suggestedRoles?: string[]; skills?: string[]; isPublished?: boolean }[];
}

describe("students and open jobs, for officers", () => {
  const officer = new ObjectId().toString();
  let db: Db;
  let stop: () => Promise<void>;

  beforeAll(async () => ({ db, stop } = await startTestDatabase()), 60_000);
  afterAll(() => stop());
  beforeEach(async () => {
    for (const { name } of await db.listCollections().toArray()) await db.collection(name).deleteMany({});
    signedIn.user = { id: officer, role: "ADMIN" };
  });

  async function add({ name, cgpa, branch, resumes = [] }: Person): Promise<string> {
    const _id = new ObjectId();
    const id = _id.toString();
    const fact = (value: unknown) => (value === undefined ? undefined : { value, source: "STUDENT" });
    await db.collection("users").insertOne({
      _id, name, email: `${id}@college.example`, role: "STUDENT", passwordHash: "secret-hash", facts: { cgpa: fact(cgpa), branch: fact(branch) },
    });
    for (const [n, { role, suggestedRoles = [], skills = [], isPublished = true }] of resumes.entries()) {
      const resumeId = `${id}-${n}`;
      await db.collection<{ _id: string }>("resumes").insertOne({
        _id: resumeId, studentId: id, role, suggestedRoles, isPublished, activeVersionId: `${resumeId}:v1`, createdAt: new Date(2026, 0, 1),
        updatedAt: new Date(), fileId: "f", fileName: "private_name.pdf", contentHash: resumeId, status: "READY", error: null, needsCheck: false, hasHiddenText: false,
      } as { _id: string });
      await db.collection("proofItems").insertOne({
        studentId: id, resumeId, resumeVersionId: `${resumeId}:v1`, itemKey: "p1", position: 0, type: "PROJECT", title: "App", text: skills.join(" "),
        skills: skills.map((skill) => ({ name: skill, use: "USED", quote: skill })), months: null, hasOutcome: false, isPublished,
      });
    }
    return id;
  }

  const addClass = async () => ({
    asha: await add({ name: "Asha Rao", cgpa: 9.1, branch: "CSE", resumes: [{ role: "SDE", suggestedRoles: ["SDE", "AI"], skills: ["python"] }] }),
    bilal: await add({ name: "bilal (Ahmed)", cgpa: 7.2, branch: "ECE", resumes: [{ role: "SDE", skills: ["react"] }] }),
    charu: await add({ name: "Charu Goel", branch: "Textile", resumes: [{ role: "AI", skills: ["python"], isPublished: false }] }),
  });

  it("lists everyone by name with what an officer needs, and nothing private", async () => {
    const { asha } = await addClass();
    const answer = await list();
    const { students: rows, counts, cursor, hasShortlists } = dataOf(answer);

    expect(rows.map(({ name }) => name)).toEqual(["Asha Rao", "bilal (Ahmed)", "Charu Goel"]);
    expect(rows[0]).toEqual({
      id: asha, name: "Asha Rao", email: `${asha}@college.example`, cgpa: 9.1, branch: "CSE", roles: ["SDE"], suggestedRoles: ["AI"], shortlisted: 0, status: "NOT_PLACED", resume: "GOOD",
    });
    expect(rows[2]).toMatchObject({ cgpa: null, roles: [], resume: "MISSING" });
    expect({ counts, cursor, hasShortlists }).toEqual({ counts: { ALL: 3, PLACED: 0, IN_PROCESS: 0, NOT_PLACED: 3, NOT_SHORTLISTED: 3, NO_RESUME: 1 }, cursor: null, hasShortlists: false });
    expect(JSON.stringify(answer.body)).not.toMatch(/secret-hash|private_name/);
  });

  it("filters", async () => {
    const { bilal } = await addClass();
    expect(await names("q=(ahm")).toEqual(["bilal (Ahmed)"]);
    expect(await names("q=.*")).toEqual([]);
    expect(await names("role=AI")).toEqual(["Asha Rao"]);
    expect(await names("role=SDE&skill=react")).toEqual(["bilal (Ahmed)"]);
    expect(await names("skill=python")).toEqual(["Asha Rao"]);
    expect(await names("branch=OTHER")).toEqual(["Charu Goel"]);
    expect(await names("minCgpa=7&maxCgpa=8")).toEqual(["bilal (Ahmed)"]);
    expect(await names("view=NO_RESUME")).toEqual(["Charu Goel"]);
    expect(codeOf(await list("role=BOSS"))).toEqual([400, "INVALID"]);

    await db.collection("shortlists").insertMany([{ jobId: "a", studentId: bilal }, { jobId: "b", studentId: bilal }]);
    const found = dataOf(await list("view=NOT_SHORTLISTED"));
    expect(found.students.map(({ name }) => name)).toEqual(["Asha Rao", "Charu Goel"]);
    expect(found).toMatchObject({ hasShortlists: true, counts: { ALL: 3, NOT_SHORTLISTED: 2 } });
    expect(dataOf(await list("q=bilal")).students[0].shortlisted).toBe(2);
  });

  it("goes through every page once, also with equal names", async () => {
    const people = Array.from({ length: 120 }, (_, n) => ({
      _id: new ObjectId(), name: n % 3 === 0 ? "Same Name" : `student ${n % 40}`, email: `${n}@college.example`, role: "STUDENT",
    }));
    await db.collection("users").insertMany(people);
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: StudentList = dataOf(await list(cursor ? `cursor=${cursor}` : ""));
      seen.push(...page.students.map(({ id }) => id));
      cursor = page.cursor;
    } while (cursor);
    expect(seen).toHaveLength(120);
    expect(new Set(seen).size).toBe(120);

    await db.collection("users").deleteOne({ _id: new ObjectId(seen[49]) });
    expect(codeOf(await list(`cursor=${seen[49]}`))).toEqual([409, "CONFLICT"]);
    expect(codeOf(await list("cursor[$ne]=x&cursor=1"))).toEqual([400, "INVALID"]);
  });

  it("exports what the filter shows, without formulas, and says who did it", async () => {
    await add({ name: "=1+1", cgpa: 8, branch: "CSE", resumes: [{ role: "AI", skills: ["python"] }] });
    await add({ name: "Bela", cgpa: 6 });
    const response = await exportRoute.GET(request("/api/admin/students/export?minCgpa=7"), { params: Promise.resolve({}) });
    // Not text(), which would drop the mark that tells Excel the file is UTF-8.
    const lines = Buffer.from(await response.arrayBuffer()).toString("utf8").split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe("\uFEFFName,Email,Branch,CGPA,Graduating,Roles,Suggested roles,Shortlisted,Placement,Resume");
    expect(lines[1]).toMatch(/^'=1\+1,.*@college\.example,Computer Science \(CSE\),8,,AI,,0,Not placed,Good$/);
    const audit = await db.collection("auditLogs").find().toArray();
    expect(audit).toMatchObject([{ action: "STUDENTS_EXPORTED", actorId: officer, targetId: null }]);
  });

  describe("opening a job", () => {
    const jobs = () => db.collection("jobQueue").find({ type: "matches.update" }).toArray();

    async function addJob(status: string): Promise<string> {
      const now = new Date();
      const id = new ObjectId().toString();
      await db.collection<{ _id: string }>("jobs").insertOne({
        _id: id, companyId: "c", title: "Intern", role: "AI", fileId: "f", checklistVersion: 1, isOpen: false, createdAt: now, updatedAt: now,
      } as { _id: string });
      await db.collection<{ _id: string }>("checklists").insertOne({
        _id: id, jobId: id, version: 1, revision: 1, isEdited: true, status, items: [], rules: [], notCheckable: [], unfair: [], hasOrder: false, roleTags: [],
        jdText: "", source: "FORM", draftedBy: "AI", notes: [], form: null, schemaVersion: 1, approvedAt: null, approvedBy: null, createdAt: now, updatedAt: now,
      } as { _id: string });
      return id;
    }

    it("starts the work for resumes it missed, once", async () => {
      const id = await addJob("APPROVED");
      expect((await setOpen(id, true)).status).toBe(200);
      expect((await setOpen(id, true)).status).toBe(200);
      expect(await db.collection("jobs").findOne()).toMatchObject({ isOpen: true });
      expect(await jobs()).toMatchObject([{ payload: { jobId: id }, state: "WAITING", studentId: null }]);

      expect((await setOpen(id, false)).status).toBe(200);
      expect(await db.collection("jobs").findOne()).toMatchObject({ isOpen: false });
      expect(await db.collection("auditLogs").distinct("action")).toEqual(["JOB_CLOSED", "JOB_OPENED"]);
    });

    it("needs an approved checklist, and a job that exists", async () => {
      const id = await addJob("DRAFT");
      expect(codeOf(await setOpen(id, true))).toEqual([409, "CONFLICT"]);
      expect(codeOf(await setOpen("none", true))).toEqual([404, "NOT_FOUND"]);
      expect(codeOf(await setOpen(id, "yes"))).toEqual([400, "INVALID"]);
      expect(await jobs()).toEqual([]);
    });

    it("is not the only start: a student who puts a resume in use is matched too", async () => {
      const id = await add({ name: "Asha", resumes: [{ role: "SDE", isPublished: false }] });
      signedIn.user = { id, role: "STUDENT" };
      const setInUse = (isPublished: boolean) =>
        call(publish.POST, "/", { id: `${id}-0` }, json("POST", { isPublished }));
      expect((await setInUse(true)).status).toBe(200);
      expect((await setInUse(false)).status).toBe(200);
      expect(await jobs()).toMatchObject([{ payload: { studentId: id } }]);
    });
  });

  it("forgets the waiting work and results of a deleted student", async () => {
    const id = await add({ name: "Asha" });
    await db.collection("users").updateOne({}, { $set: { passwordHash: await bcrypt.hash("a-long-password", 4) } });
    await db.collection("jobQueue").insertMany([id, "b"].map((studentId) => ({ key: studentId, type: "matches.update", payload: { studentId } })));
    await db.collection<{ _id: string }>("runs").insertOne({ _id: "run", status: "DONE", newResults: 2 } as { _id: string });
    await db.collection("runUpdates").insertMany([{ runId: "run", studentId: id }, { runId: "run", studentId: "b" }]);
    await deleteAccount(id, "a-long-password");
    expect(await db.collection("jobQueue").distinct("key")).toEqual(["b"]);
    expect(await db.collection("runUpdates").distinct("studentId")).toEqual(["b"]);
    expect(await db.collection("runs").findOne()).toMatchObject({ newResults: 1 });
  });

  it("refuses students and visitors on every route", async () => {
    const download = async (): Promise<Answer<unknown>> => {
      const response = await exportRoute.GET(request("/api/admin/students/export"), { params: Promise.resolve({}) });
      return { status: response.status, body: await response.json() };
    };
    signedIn.user = { id: await add({ name: "Asha" }), role: "STUDENT" };
    for (const work of [list, download, () => setOpen("x", true)]) expect(codeOf(await work())).toEqual([403, "FORBIDDEN"]);
    signedIn.user = null;
    for (const work of [list, download, () => setOpen("x", true)]) expect(codeOf(await work())).toEqual([401, "UNAUTHENTICATED"]);
  });
});
