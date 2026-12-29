import { hash } from "bcryptjs";
import { ObjectId, type Db } from "mongodb";
import * as explainRoute from "@/app/api/admin/insights/explain/route";
import * as query from "@/app/api/admin/insights/query/route";
import * as views from "@/app/api/admin/insights/views/route";
import * as oneView from "@/app/api/admin/insights/views/[id]/route";
import type { Result } from "@/lib/http/result";
import { deleteAccount } from "@/lib/services/accountService";
import type { Explanation, ExploreCell, ExploreTable, SavedViewView } from "@/lib/services/exploreService";
import { MADE } from "../../helpers/madeSeason";
import { codeOf, dataOf, type Answer } from "../resumes/api";
import { json, request, signedIn } from "../resumes/session";
import { startTestDatabase } from "../testDatabase";
import { addSeason, userId } from "./seasonDocs";

jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("../../../lib/auth/session", () => ({
  getSession: async () => jest.requireActual("../resumes/session").signedIn,
}));

jest.setTimeout(60_000);

const none = { params: Promise.resolve({}) };
async function read<T>(response: Promise<Response>): Promise<Answer<T>> {
  const { status, ...rest } = await response.then(async (answer) => ({ status: answer.status, body: (await answer.json()) as Result<T> }));
  return { status, ...rest };
}
const ask = <T = ExploreTable>(input: object) => read<T>(query.POST(request("/api/admin/insights/query", json("POST", input)), none));
const explain = (input: object) => read<Explanation>(explainRoute.POST(request("/api/admin/insights/explain", json("POST", input)), none));
const save = (input: object) => read<{ view: SavedViewView }>(views.POST(request("/api/admin/insights/views", json("POST", input)), none));
const list = () => read<{ views: SavedViewView[] }>(views.GET(request("/api/admin/insights/views"), none));
const remove = (id: string) =>
  read<{ id: string }>(oneView.DELETE(request(`/api/admin/insights/views/${id}`, { method: "DELETE" }), { params: Promise.resolve({ id }) }));

describe("Explore and Explain", () => {
  const officer = { id: new ObjectId().toString(), role: "ADMIN" as const };
  let db: Db;
  let stop: () => Promise<void>;

  beforeAll(async () => ({ db, stop } = await startTestDatabase()), 60_000);
  afterAll(() => stop());
  beforeEach(async () => {
    await db.collection("rateLimits").deleteMany({});
    signedIn.user = officer;
  });

  it("answers for an empty database", async () => {
    expect(dataOf(await ask({ measure: "STUDENTS", rows: "BRANCH", columns: "CGPA" }))).toMatchObject({ season: "UNKNOWN", rows: [], columns: [], cells: [], total: { count: 0 } });
    expect(codeOf(await explain({ unit: "STUDENTS", ids: ["a"] }))).toEqual([400, "INVALID"]);
  });

  describe("with a made-up season", () => {
    beforeAll(() => addSeason(db), 60_000);

    it("gives the same numbers as the database, cell by cell", async () => {
      const table = dataOf(await ask({ measure: "STUDENTS", rows: "BRANCH", columns: "CGPA" }));
      expect(table.rows.map(({ label }) => label)).toContain("Mechanical (ME)");
      const from = { UNDER_6_5: [0, 6.5], "6_5_TO_7_5": [6.5, 7.5], "7_5_TO_8_5": [7.5, 8.5], "8_5_AND_UP": [8.5, 11] } as Record<string, [number, number]>;
      for (const [r, { key: branch }] of table.rows.entries()) {
        for (const [c, { key: band }] of table.columns.entries()) {
          const cgpa = from[band] ? { $gte: from[band][0], $lt: from[band][1] } : null;
          expect(table.cells[r][c].count).toBe(await db.collection("users").countDocuments({ role: "STUDENT", "facts.branch.value": branch, "facts.cgpa.value": cgpa }));
        }
      }

      const byJob = dataOf(await ask({ measure: "RESULTS", rows: "JOB", columns: "GROUP" }));
      expect(byJob.total.count).toBe(await db.collection("runResults").countDocuments());
      for (const [r, { key: jobId }] of byJob.rows.entries()) {
        for (const [c, { key: group }] of byJob.columns.entries()) {
          expect(byJob.cells[r][c].count).toBe(await db.collection("runResults").countDocuments({ jobId, group }));
        }
      }
      const offers = dataOf(await ask({ measure: "ENTRIES", show: "OFFER", rows: "GROUP" }));
      for (const { key: sentGroup, total } of offers.rows) {
        expect([total.count, total.total]).toEqual([
          await db.collection("shortlists").countDocuments({ sentGroup, stage: { $in: ["OFFER", "ACCEPTED"] } }), await db.collection("shortlists").countDocuments({ sentGroup }),
        ]);
      }
    });

    it("opens exactly the students behind a cell", async () => {
      const question = { measure: "STUDENTS", show: "PLACED", rows: "BRANCH", columns: "SKILL", only: { CGPA: ["7_5_TO_8_5"] }, hasResume: true };
      const table = dataOf(await ask(question));
      const [r, c] = [0, table.columns.findIndex(({ key }) => key === "sql")];
      const cell = dataOf(await ask<ExploreCell>({ ...question, cell: { row: table.rows[r].key, column: "sql" } }));
      expect({ count: cell.count, total: cell.total }).toEqual({ count: table.cells[r][c].count, total: table.cells[r][c].total });
      expect(cell.studentIds).toHaveLength(cell.count);
      const expected = MADE[2028].students.filter(({ branch, cgpa, skills, resumeReadyOn }) =>
        branch === table.rows[r].key && cgpa !== null && cgpa >= 7.5 && cgpa < 8.5 && resumeReadyOn && (skills as Record<string, string>).SQL === "USED");
      expect(cell.ofStudentIds.toSorted()).toEqual(expected.map(({ id }) => userId(id)).toSorted());
      expect(cell.people.map(({ id }) => id).toSorted()).toEqual(cell.ofStudentIds.toSorted());
    });

    it("explains who the company test stopped, and stays quiet about CGPA", async () => {
      const entries = await db.collection("shortlists").find({ stoppedBy: "TEST" }).toArray();
      const ids = entries.map(({ _id }) => String(_id));
      const found = dataOf(await explain({ unit: "SENT", ids: [...ids, "gone"] }));
      expect(found).toMatchObject({
        group: { count: ids.length, students: new Set(entries.map(({ studentId }) => studentId)).size }, others: { count: MADE[2028].totals.sent - ids.length }, notFound: 1,
      });
      const verdict = (fact: string, value: string) => found.differences.find((one) => one.fact === fact && one.value === value)?.verdict;
      expect([verdict("BRANCH", "ECE"), verdict("CORE_ONLY_LISTED", "yes")]).toEqual(["LIKELY", "LIKELY"]);
      expect(found.differences.find(({ value }) => value === "ECE")).toMatchObject({ label: "Electronics and Communication (ECE)", inGroup: { share: expect.any(Number), range: { low: expect.any(Number) } } });
      expect(found.differences.filter(({ fact }) => fact === "CGPA").some((one) => one.verdict === "LIKELY")).toBe(false);
    });

    it("explains a group of students, without the fact it was chosen by", async () => {
      const ids = MADE[2028].students.filter(({ branch }) => branch === "ME").map(({ id }) => userId(id));
      const { differences } = dataOf(await explain({ unit: "STUDENTS", ids, leaveOut: ["BRANCH"] }));
      expect(differences.some(({ fact }) => fact === "BRANCH")).toBe(false);
      expect(differences.find(({ fact }) => fact === "HAS_RESUME")?.verdict).toBe("LIKELY");
      expect(codeOf(await explain({ unit: "STUDENTS", ids: ids.slice(0, 9) }))).toEqual([400, "INVALID"]);
      expect(codeOf(await explain({ unit: "STUDENTS", ids, branch: "ME" }))).toEqual([400, "INVALID"]);
    });

    it("answers in under a second", async () => {
      const slowest: Record<string, number> = {};
      const measure = async (name: string, work: () => Promise<Answer<unknown>>) => {
        for (let turn = 0; turn < 3; turn += 1) {
          const started = performance.now();
          const answer = await work();
          slowest[name] = Math.max(slowest[name] ?? 0, Math.round(performance.now() - started));
          dataOf(answer);
        }
      };
      await measure("students by branch and CGPA", () => ask({ measure: "STUDENTS", show: "PLACED", rows: "BRANCH", columns: "CGPA" }));
      await measure("results by job and skill", () => ask({ measure: "RESULTS", show: "GOOD_MATCH", rows: "JOB", columns: "SKILL" }));
      const ids = (await db.collection("shortlists").find({ stoppedBy: "TEST" }).toArray()).map(({ _id }) => String(_id));
      await measure("explain", () => explain({ unit: "SENT", ids }));
      process.stdout.write(`Slowest of 3, in ms, with 500 students and 24 jobs: ${JSON.stringify(slowest)}\n`);
      for (const time of Object.values(slowest)) expect(time).toBeLessThan(1_000);
    });
  });

  it("keeps an officer's views to that officer", async () => {
    const question = { measure: "STUDENTS", show: "PLACED", rows: "BRANCH", columns: "CGPA", only: { SKILL: ["python"] } };
    const { view } = dataOf(await save({ name: " Monthly report ", question }));
    expect(view).toMatchObject({ name: "Monthly report", question });
    expect(codeOf(await save({ name: "Monthly report", question }))).toEqual([409, "CONFLICT"]);
    expect(codeOf(await save({ name: "", question }))).toEqual([400, "INVALID"]);
    expect(codeOf(await save({ name: "Bad", question: { ...question, rows: "email" } }))).toEqual([400, "INVALID"]);
    expect(dataOf(await list()).views).toEqual([view]);
    dataOf(await ask(view.question));

    signedIn.user = { ...officer, id: new ObjectId().toString() };
    expect(dataOf(await list()).views).toEqual([]);
    expect(codeOf(await remove(view.id))).toEqual([404, "NOT_FOUND"]);
    signedIn.user = officer;
    expect(dataOf(await remove(view.id)).id).toBe(view.id);
    expect(dataOf(await list()).views).toEqual([]);
  });

  it("forgets the views of a deleted officer", async () => {
    const passwordHash = await hash("made-up-password", 4);
    const officers = [officer.id, new ObjectId().toString()].map((id) => ({ _id: new ObjectId(id), role: "ADMIN", name: "O", email: `${id}@x`, passwordHash }));
    await db.collection("users").insertMany(officers);
    dataOf(await save({ name: "Mine", question: { measure: "STUDENTS", rows: "BRANCH" } }));
    await deleteAccount(officer.id, "made-up-password");
    expect(await db.collection("savedViews").countDocuments()).toBe(0);
  });

  it("refuses what is not on the lists, and other people", async () => {
    for (const input of [{}, { measure: "STUDENTS", rows: "passwordHash" }, { measure: "STUDENTS", rows: "BRANCH", only: { $where: ["1"] } }, { measure: "OFFERS", rows: "REASON" }]) {
      expect(codeOf(await ask(input))).toEqual([400, "INVALID"]);
    }
    expect(codeOf(await explain({ unit: "OFFICERS", ids: ["a"] }))).toEqual([400, "INVALID"]);
    const all = [() => ask({ measure: "STUDENTS", rows: "BRANCH" }), () => explain({ unit: "STUDENTS", ids: ["a"] }), list, () => save({}), () => remove("x")];
    signedIn.user = { ...officer, role: "STUDENT" };
    for (const work of all) expect(codeOf(await work())).toEqual([403, "FORBIDDEN"]);
    signedIn.user = null;
    for (const work of all) expect(codeOf(await work())).toEqual([401, "UNAUTHENTICATED"]);
  });
});
