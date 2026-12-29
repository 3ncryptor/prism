import { readFileSync } from "node:fs";
import { ObjectId, type Db } from "mongodb";
import { after } from "next/server";
import { callRunner } from "@/lib/jobs/enqueue";
import { saveRoleCriteria } from "@/lib/services/roleCriteriaService";
import type { ChecklistView } from "@/lib/services/jobService";
import { startAiService } from "../aiService";
import { codeOf, dataOf } from "../resumes/api";
import { signedIn } from "../resumes/session";
import { startTestDatabase } from "../testDatabase";
import { officerApi as api } from "./api";

jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("../../../lib/auth/session", () => ({
  getSession: async () => jest.requireActual("../resumes/session").signedIn,
}));

const JD = readFileSync("ai/evals/data/made/e4/jd-06-any-one-of.pdf");
const BROKEN = Buffer.from("%PDF-1.7 nothing to read here");
const COLLECTIONS = ["companies", "jobs", "checklists", "jobQueue", "files.files", "files.chunks", "auditLogs", "users", "resumes", "rateLimits", "roleCriteria"];
const SCRIPT = `<script>alert("x")</script>`;

jest.setTimeout(60_000);

describe("companies, JDs and checklists with the real AI service and MongoDB, AI off", () => {
  const originalEnv = { ...process.env };
  const cleanUp: (() => Promise<void>)[] = [];
  const officer = new ObjectId().toString();
  const colleague = new ObjectId().toString();
  let db: Db;

  const signIn = (id: string, role: "ADMIN" | "STUDENT" = "ADMIN") => (signedIn.user = { id, role });
  const count = (name: string, filter = {}) => db.collection(name).countDocuments(filter);
  const audits = async () => (await db.collection("auditLogs").find().toArray()).map(({ action }) => action);
  const addCompany = async (name = "Acme") => dataOf(await api.addCompany(name)).company.id;
  const checklistOf = async (id: string) => dataOf(await api.job(id)).checklist;
  /** A job whose draft is ready. */
  const addDrafted = async (pdf: Uint8Array = JD) => {
    const { job } = dataOf(await api.uploadJd(await addCompany(`Company ${new ObjectId()}`), pdf));
    await callRunner();
    return job.id;
  };
  /** What the page sends back: only the fields an officer can change. */
  const inputFrom = ({ version, revision, items, rules }: ChecklistView) => ({ version, revision, items, rules });

  beforeAll(async () => {
    const database = await startTestDatabase();
    db = database.db;
    cleanUp.push(database.stop);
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

  it("goes from a PDF to an approved checklist without typing", async () => {
    const companyId = await addCompany();
    const uploaded = await api.uploadJd(companyId, JD);
    expect(uploaded.status).toBe(202);
    const { id } = dataOf(uploaded).job;
    expect(dataOf(uploaded).job).toMatchObject({ companyId, title: "AI Engineer Intern", roles: ["AI"], stage: "READING", isOpen: true });

    // What `after()` does once the response is sent.
    await (jest.mocked(after).mock.calls[0][0] as () => Promise<void>)();

    const { job, company, checklist } = dataOf(await api.job(id));
    expect(job).toMatchObject({ stage: "DRAFT", error: null, version: 1 });
    expect(company).toEqual({ id: companyId, name: "Acme" });
    expect(checklist).toMatchObject({ status: "DRAFT", draftedBy: "SKILL_LIST", revision: 0 });
    expect(checklist.items.some(({ kind }) => kind === "MUST")).toBe(true);
    expect(checklist.items.every(({ jdQuote }) => jdQuote)).toBe(true);
    expect(checklist).not.toHaveProperty("form");

    const approved = dataOf(await api.approve(id, { version: 1, revision: 0 })).checklist;
    expect(approved.status).toBe("APPROVED");
    expect(dataOf(await api.job(id)).job.stage).toBe("APPROVED");
    expect(await audits()).toEqual(["COMPANY_CREATED", "JOB_CREATED", "CHECKLIST_APPROVED"]);
    const entry = await db.collection("auditLogs").findOne({ action: "CHECKLIST_APPROVED" });
    expect(Object.keys(entry!).sort()).toEqual(["_id", "action", "actorId", "createdAt", "targetId"]);
  });

  it("starts a new job from the role's usual criteria, and never changes an old one", async () => {
    const save = (mustHaves: string[]) => saveRoleCriteria({ role: "AI", mustHaves, minCgpa: null, branches: ["CSE"] }, officer);
    const namesIn = ({ items }: ChecklistView) => items.map(({ skills }) => skills).flat();
    await save(["kubernetes"]);
    const id = await addDrafted();
    const first = await checklistOf(id);
    expect(namesIn(first)).toContain("kubernetes");
    expect(first.rules).toContainEqual(expect.objectContaining({ type: "BRANCH", anyOf: ["CSE"] }));
    expect(first.notes.join(" ")).toContain("usual criteria for AI");

    await save(["terraform"]);
    expect(namesIn(await checklistOf(id))).not.toContain("terraform");
    expect(namesIn(await checklistOf(await addDrafted()))).toContain("terraform");
  });

  it("keeps one company per name, also when two officers add it at once", async () => {
    const answers = await Promise.all([api.addCompany("Acme Labs"), api.addCompany(" acme  labs ")]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(codeOf(await api.addCompany("ACMELABS"))).toEqual([409, "CONFLICT"]);
    for (const name of ["", "  ", "\u200b", "x".repeat(101), 5]) {
      expect(codeOf(await api.addCompany(name))).toEqual([400, "INVALID"]);
    }
    expect(await count("companies")).toBe(1);
  });

  it("lists companies with what waits, and shows one with its jobs, notes and habits", async () => {
    const quiet = await addCompany("Quiet");
    const acme = await addCompany("Acme");
    for (const title of ["First", "Second"]) await api.uploadJd(acme, JD, { title, role: "SDE" });
    await callRunner();
    await api.uploadJd(acme, BROKEN, { title: "Third", role: "SDE" });

    expect(dataOf(await api.companies()).companies).toMatchObject([
      { id: acme, name: "Acme", jobs: 3, openJobs: 3, drafting: 1, toApprove: 2, failed: 0 },
      { id: quiet, jobs: 0, openJobs: 0 },
    ]);
    await callRunner();
    expect(dataOf(await api.companies()).companies[0]).toMatchObject({ drafting: 0, toApprove: 2, failed: 1 });

    expect(dataOf(await api.saveNotes(acme, ` ${SCRIPT} `)).company.notes).toBe(SCRIPT);
    const { company, jobs, habits } = dataOf(await api.company(acme));
    expect(company).toEqual({ id: acme, name: "Acme", notes: SCRIPT });
    expect(jobs.map(({ title, stage }) => [title, stage])).toEqual([["Third", "FAILED"], ["Second", "DRAFT"], ["First", "DRAFT"]]);
    expect(habits).toMatchObject({ jobs: 2 });
    expect(habits!.skills[0].inJobs).toBe(2);
    expect(await audits()).toContain("COMPANY_EDITED");
  });

  it("refuses a bad upload and keeps nothing", async () => {
    const id = await addCompany();
    const good = { title: "SDE", role: "SDE" };
    const tooBig = Buffer.concat([Buffer.from("%PDF-1.7"), Buffer.alloc(5_000_000)]);

    expect(codeOf(await api.uploadJd(id, null, good))).toEqual([400, "INVALID"]);
    expect(codeOf(await api.uploadJd(id, Buffer.from("PK a zip file"), good))).toEqual([400, "INVALID"]);
    expect(codeOf(await api.uploadJd(id, tooBig, good))).toEqual([400, "INVALID"]);
    expect(codeOf(await api.uploadJd(id, JD, { title: " ", role: "SDE" }))).toEqual([400, "INVALID"]);
    expect(codeOf(await api.uploadJd(id, JD, { title: "SDE", role: "CHEF" }))).toEqual([400, "INVALID"]);
    expect(codeOf(await api.uploadJd("missing", JD, good))).toEqual([404, "NOT_FOUND"]);

    for (const name of ["jobs", "checklists", "jobQueue", "files.files", "files.chunks"]) expect(await count(name)).toBe(0);
  });

  it("removes the file when the queue is full", async () => {
    const id = await addCompany();
    const waiting = Array.from({ length: 200 }, (_, n) => ({ key: `k${n}`, state: "WAITING" }));
    await db.collection("jobQueue").insertMany(waiting);

    expect(codeOf(await api.uploadJd(id, JD))).toEqual([429, "RATE_LIMITED"]);

    for (const name of ["jobs", "checklists", "files.files"]) expect(await count(name)).toBe(0);
  });

  it("lets the officer write the list by hand when the file can't be read", async () => {
    const id = await addDrafted(BROKEN);
    const { job, checklist } = dataOf(await api.job(id));
    expect(job).toMatchObject({ stage: "FAILED", error: { canRetry: false } });
    expect(job.error?.message).toMatch(/could not be read/);
    expect(checklist).toMatchObject({ items: [], draftedBy: "NOBODY" });
    expect(codeOf(await api.retry(id))).toEqual([409, "CONFLICT"]);
    expect(codeOf(await api.approve(id, { version: 1, revision: 0 }))).toEqual([400, "INVALID"]);

    const item = {
      id: "own-1", kind: "MUST", core: true, text: `Python ${SCRIPT}`, skills: ["python"],
      anyOf: false, acceptEquivalents: [], check: "NAMED_SKILL", jdQuote: "invented",
    };
    const saved = dataOf(await api.save(id, { version: 1, revision: 0, items: [item], rules: [] })).checklist;

    expect(saved).toMatchObject({ version: 1, revision: 1, items: [{ ...item, jdQuote: null }] });
    expect(dataOf(await api.job(id)).job.stage).toBe("DRAFT");
    expect(dataOf(await api.approve(id, { version: 1, revision: 1 })).checklist.status).toBe("APPROVED");
  });

  it("tries again after a failure, but never over an officer's work", async () => {
    const { job } = dataOf(await api.uploadJd(await addCompany(), JD));
    expect(codeOf(await api.retry(job.id))).toEqual([409, "CONFLICT"]);
    const error = { code: "STOPPED", message: "This work stopped several times without an answer" };
    const fail = () => db.collection("jobQueue").updateOne({}, { $set: { state: "FAILED", error } });
    await fail();
    expect(dataOf(await api.job(job.id)).job).toMatchObject({ stage: "FAILED", error: { message: error.message, canRetry: true } });

    expect(dataOf(await api.retry(job.id)).job.stage).toBe("READING");
    await callRunner();
    const drafted = await checklistOf(job.id);
    expect(drafted.items.length).toBeGreaterThan(0);

    await fail();
    dataOf(await api.save(job.id, { ...inputFrom(drafted), rules: [] }));
    expect(codeOf(await api.retry(job.id))).toEqual([409, "CONFLICT"]);
  });

  it("saves or tries again when both are asked at once, never both", async () => {
    for (let round = 0; round < 5; round += 1) {
      const { job } = dataOf(await api.uploadJd(await addCompany(`Round ${round}`), JD));
      const error = { code: "STOPPED", message: "Stopped" };
      await db.collection("jobQueue").updateMany({}, { $set: { state: "FAILED", error } });
      const empty = { version: 1, revision: 0, items: [], rules: [] };

      const answers = await Promise.all([api.save(job.id, empty), api.retry(job.id)]);

      expect(answers.filter(({ body }) => body.ok)).toHaveLength(1);
      expect(answers.filter(({ status }) => status === 409)).toHaveLength(1);
    }
  });

  it("makes a lost job again when an officer opens any company or job", async () => {
    const { job } = dataOf(await api.uploadJd(await addCompany(), JD));
    await db.collection("jobQueue").deleteMany({});
    jest.mocked(after).mockClear();

    await api.companies();

    expect(after).toHaveBeenCalledTimes(1);
    await callRunner();
    expect(dataOf(await api.job(job.id)).job.stage).toBe("DRAFT");
    await db.collection("jobQueue").deleteMany({});
    await api.companies();
    expect(await count("jobQueue")).toBe(0); // the draft is written, so nothing was lost
  });

  it("does not let anyone edit while Prism drafts", async () => {
    const { job } = dataOf(await api.uploadJd(await addCompany(), JD));
    const seen = { version: 1, revision: 0 };
    expect(codeOf(await api.save(job.id, { ...seen, items: [], rules: [] }))).toEqual([409, "CONFLICT"]);
    expect(codeOf(await api.approve(job.id, seen))).toEqual([409, "CONFLICT"]);
  });

  it("changes, adds, removes and reorders items, and keeps the JD's own quotes", async () => {
    const id = await addDrafted();
    const before = await checklistOf(id);
    const [first, second] = before.items;
    const added = { ...first, id: "own-1", text: "Good at SQL", skills: ["sql"], anyOf: false, core: false, kind: "NICE" };
    const items = [added, { ...second, jdQuote: "changed" }, { ...first, text: "Reworded" }];

    const saved = dataOf(await api.save(id, { ...inputFrom(before), items })).checklist;

    expect(saved.items.map(({ id: itemId, text, jdQuote }) => [itemId, text, jdQuote])).toEqual([
      ["own-1", "Good at SQL", null],
      [second.id, second.text, second.jdQuote],
      [first.id, "Reworded", first.jdQuote],
    ]);
    expect(await checklistOf(id)).toEqual(saved);
  });

  it("refuses a checklist that breaks its own rules", async () => {
    const id = await addDrafted();
    const checklist = await checklistOf(id);
    const [item] = checklist.items;
    const plain = { ...item, kind: "MUST", core: false, anyOf: false, skills: ["python"], acceptEquivalents: [] };
    const cgpa = { type: "MIN_CGPA", value: 8, blocking: true };
    const bad = [
      { items: Array.from({ length: 13 }, (_, n) => ({ ...plain, id: `x${n}` })) },
      { items: Array.from({ length: 4 }, (_, n) => ({ ...plain, id: `x${n}`, core: true })) },
      { items: [plain, plain] },
      { items: [{ ...plain, kind: "NICE", core: true }] },
      { items: [{ ...plain, check: "NAMED_SKILL", skills: [] }] },
      { items: [{ ...plain, skills: ["python", "sql"], acceptEquivalents: ["java"] }] },
      { items: [{ ...plain, skills: ["telepathy"] }] },
      { items: [{ ...plain, text: " " }] },
      { rules: [cgpa, cgpa] },
      { rules: [{ ...cgpa, value: 11 }] },
      { rules: [{ type: "BRANCH", anyOf: [], blocking: true }] },
    ];
    for (const change of bad) {
      expect([change, codeOf(await api.save(id, { ...inputFrom(checklist), ...change }))]).toEqual([change, [400, "INVALID"]]);
    }
    expect(await checklistOf(id)).toEqual(checklist);
  });

  it("tells the second of two officers that the checklist changed", async () => {
    const id = await addDrafted();
    const seen = inputFrom(await checklistOf(id));
    const save = (officerId: string, text: string) => {
      signIn(officerId);
      return api.save(id, { ...seen, items: seen.items.map((item) => ({ ...item, text })) });
    };

    expect((await save(officer, "Mine")).status).toBe(200);
    expect(codeOf(await save(colleague, "Theirs"))).toEqual([409, "CONFLICT"]);
    expect(codeOf(await api.approve(id, seen))).toEqual([409, "CONFLICT"]);
    expect((await checklistOf(id)).items[0].text).toBe("Mine");

    const now = inputFrom(await checklistOf(id));
    const [first, second, approved] = await Promise.all([api.save(id, now), api.save(id, now), api.approve(id, now)]);
    expect([first, second].filter(({ body }) => body.ok)).toHaveLength(1);
    // Approved first: the save began draft 2. Saved first: the approval is refused, because it saw older criteria.
    expect((await checklistOf(id)).version).toBe(approved.body.ok ? 2 : 1);
  });

  it("never changes an approved version: editing makes the next one", async () => {
    const id = await addDrafted();
    const draft = await checklistOf(id);
    await Promise.all([api.approve(id, draft), api.approve(id, draft)]);
    expect(await count("auditLogs", { action: "CHECKLIST_APPROVED" })).toBe(1);
    const approved = await db.collection("checklists").findOne({ jobId: id });
    const shorter = { ...inputFrom(draft), items: draft.items.slice(0, 1), rules: [] };

    const answers = await Promise.all([api.save(id, shorter), api.save(id, shorter)]);

    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    const { job, checklist } = dataOf(await api.job(id));
    expect(job).toMatchObject({ version: 2, stage: "DRAFT" });
    expect(checklist).toMatchObject({ version: 2, revision: 1, status: "DRAFT", approvedAt: null });
    expect(checklist.items).toHaveLength(1);
    expect(checklist.jdText).toBe(draft.jdText);
    expect(await db.collection("checklists").findOne({ jobId: id, version: 1 })).toEqual(approved);
  });

  it("counts 500 students as the officer types, in under 300 ms", async () => {
    const id = await addDrafted();
    const students = Array.from({ length: 500 }, (_, n) => ({
      _id: new ObjectId(),
      email: `s${n}@example.test`,
      role: "STUDENT",
      facts: {
        ...(n % 50 > 0 && { cgpa: { value: 6 + (n % 40) / 10, source: "STUDENT" } }),
        branch: { value: ["Computer Science", "ECE", "Mechanical Engineering"][n % 3], source: "STUDENT" },
        batch: { value: 2028, source: "OFFICER" },
      },
    }));
    await db.collection("users").insertMany(students);
    await db.collection("resumes").insertMany(students.map(({ _id }) => ({ studentId: String(_id), role: "SDE", isPublished: true })) as object[]);
    const rules = [
      { type: "MIN_CGPA", value: 8, blocking: true },
      { type: "BRANCH", anyOf: ["CSE"], blocking: true },
      { type: "BATCH", anyOf: [2028], blocking: true },
    ];
    await api.preview(id, rules);

    const times: number[] = [];
    for (let round = 0; round < 10; round += 1) {
      const start = performance.now();
      const { preview } = dataOf(await api.preview(id, rules));
      times.push(performance.now() - start);
      expect(preview.eligible + preview.unknown + preview.excluded).toBe(500);
      expect(preview.eligible).toBeGreaterThan(0);
      expect(preview.unknown).toBeGreaterThan(0);
    }
    const slowest = Math.max(...times);
    process.stdout.write(`Preview of 500 students: ${times.map(Math.round).sort((a, b) => a - b).join(", ")} ms\n`);
    expect(slowest).toBeLessThan(300);
    expect(await count("aiCalls")).toBe(0);
  });

  it("says so when students can't be counted", async () => {
    const id = await addDrafted();
    expect(codeOf(await api.preview("missing", []))).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(await api.preview(id, [{ type: "AGE" }]))).toEqual([400, "INVALID"]);
    const url = process.env.AI_SERVICE_URL;
    process.env.AI_SERVICE_URL = "http://127.0.0.1:9";
    try {
      const answer = await api.preview(id, []);
      expect(codeOf(answer)).toEqual([500, "INTERNAL"]);
      expect(JSON.stringify(answer.body)).toContain("can't be counted right now");
    } finally {
      process.env.AI_SERVICE_URL = url;
    }
  });

  it("refuses a student and a visitor on every route (ST2)", async () => {
    const id = await addDrafted();
    const { companyId } = dataOf(await api.job(id)).job;
    const seen = inputFrom(await checklistOf(id));
    const before = await db.collection("checklists").find().toArray();
    const calls = [
      () => api.companies(),
      () => api.addCompany("Mine"),
      () => api.company(companyId),
      () => api.saveNotes(companyId, "x"),
      () => api.uploadJd(companyId, JD),
      () => api.job(id),
      () => api.retry(id),
      () => api.save(id, seen),
      () => api.approve(id, seen),
      () => api.preview(id, []),
      () => api.startRun(id),
      () => api.run(id),
      () => api.results(id, { group: "STRONG" }),
      () => api.result(id, "student"),
      () => api.publish(id, true),
      () => api.openResume(id),
      () => api.shortlist(id, "student"),
      () => api.unlist(id, "student"),
      () => api.exportList(id),
      () => api.outcomes(id),
      () => api.recordOutcomes(id, { pasted: "Asha", stage: "SENT" }),
      () => api.settle(id, "student", {}),
      () => api.unsettle(id, "student"),
      () => api.newResults(id),
      () => api.accept(id, []),
      () => api.why(id),
      () => api.student(id),
      () => api.setGoals({}),
      () => api.place(id, {}),
      () => api.unplace(id),
      () => api.today(),
      () => api.thread(id),
      () => api.ask(id, {}),
      () => api.quality(),
      () => api.previewTuning("none"),
      () => api.tune("none", null as never),
    ];
    expect(calls).toHaveLength(Object.keys(api).length);

    signIn(new ObjectId().toString(), "STUDENT");
    for (const call of calls) expect(codeOf(await call())).toEqual([403, "FORBIDDEN"]);
    signedIn.user = null;
    for (const call of calls) expect(codeOf(await call())).toEqual([401, "UNAUTHENTICATED"]);

    expect(await db.collection("checklists").find().toArray()).toEqual(before);
    expect(await count("companies")).toBe(1);
  });
});
