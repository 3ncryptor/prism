import { ObjectId, type Db } from "mongodb";
import * as views from "@/app/api/admin/insights/[view]/route";
import type { Result } from "@/lib/http/result";
import type { LeftBehindView, OutcomesView, SeasonView, SkillsView } from "@/lib/services/insightsService";
import { getToday } from "@/lib/services/todayService";
import { MADE } from "../../helpers/madeSeason";
import { codeOf, dataOf, type Answer } from "../resumes/api";
import { request, signedIn } from "../resumes/session";
import { startTestDatabase } from "../testDatabase";
import { addSeason, userId } from "./seasonDocs";

jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("../../../lib/auth/session", () => ({
  getSession: async () => jest.requireActual("../resumes/session").signedIn,
}));

jest.setTimeout(60_000);

async function get<T>(view: string, query = ""): Promise<Answer<T>> {
  const response = await views.GET(request(`/api/admin/insights/${view}?${query}`), { params: Promise.resolve({ view }) });
  return { status: response.status, body: (await response.json()) as Result<T> };
}
const seasonOf = async (query = "") => dataOf(await get<SeasonView>("season", query));

describe("Insights", () => {
  const officer = { id: new ObjectId().toString(), role: "ADMIN" as const };
  let db: Db;
  let stop: () => Promise<void>;

  beforeAll(async () => ({ db, stop } = await startTestDatabase()), 60_000);
  afterAll(() => stop());
  beforeEach(async () => {
    await db.collection("rateLimits").deleteMany({});
    signedIn.user = officer;
  });

  describe("with nothing in the database", () => {
    it.each(["season", "left-behind", "skills", "outcomes"])("%s answers with empty figures", async (view) => {
      expect(dataOf(await get<SeasonView>(view))).toMatchObject({ season: "UNKNOWN", seasons: [], people: [], summary: expect.any(String) });
    });
  });

  describe("with two made-up seasons", () => {
    beforeAll(async () => {
      await addSeason(db, MADE[2027]);
      await addSeason(db, MADE[2028]);
      // Rules out counting an account that is no student, or a student without a year.
      await db.collection("users").insertMany([{ name: "Officer", role: "ADMIN", email: "o@x" }, { name: "No Year", role: "STUDENT", email: "n@x" }]);
    }, 60_000);

    it("shows the newest season, and every number opens the students that the database holds", async () => {
      const found = await seasonOf();
      expect(found.season).toBe(2028);
      expect(found.seasons).toEqual([{ season: 2028, students: 500 }, { season: 2027, students: 490 }, { season: "UNKNOWN", students: 1 }]);
      const { students, resumeReady, eligible, shortlisted, interviewed, placed } = MADE[2028].totals.funnel;
      expect(found.funnel.map(({ count }) => count)).toEqual([students, resumeReady, eligible, shortlisted, interviewed, placed]);

      const own = (await db.collection("users").find({ "facts.batch.value": 2028 }).toArray()).map(({ _id }) => _id.toString());
      const accepted = await db.collection("shortlists").distinct("studentId", { stage: "ACCEPTED", studentId: { $in: own } });
      expect(found.funnel[5].studentIds.toSorted()).toEqual(accepted.toSorted());
      expect(found.kpis.placed.studentIds.toSorted()).toEqual(accepted.toSorted());
      const listed = await db.collection("shortlists").distinct("studentId");
      expect(found.kpis.neverShortlisted.studentIds.toSorted()).toEqual(own.filter((id) => !listed.includes(id)).toSorted());
      expect(found.people).toHaveLength(500);
      expect(JSON.stringify(found)).not.toMatch(/secret-hash|private_name/);
    });

    it("gives the same four numbers as Today", async () => {
      const { kpis, placed, funnel } = { ...(await seasonOf()), placed: (await seasonOf()).standing.placed };
      const today = await getToday();
      const oneDecimal = (value: number | null) => value && Math.round(value * 10) / 10;
      expect(today).toMatchObject({ season: 2028, withoutYear: 1 });
      expect(today.kpis).toMatchObject({
        placed: { value: kpis.placed.count, of: kpis.placed.total },
        neverShortlisted: { value: kpis.neverShortlisted.count, eligible: funnel[3].lost.count },
        daysToShortlist: { value: oneDecimal(kpis.daysToShortlist.days) },
        offersPer10Sent: { value: oneDecimal(kpis.offersPer10.per10) },
      });
      expect(placed.studentIds.toSorted()).toEqual(kpis.placed.studentIds.toSorted());
    });

    it("splits the change since last season, and puts both seasons on one calendar", async () => {
      const { change, accepted } = await seasonOf();
      expect(change).toMatchObject({ previous: 2027, before: { total: 490 }, after: { total: 500 } });
      expect(change!.mix + change!.rate).toBeCloseTo(change!.after.count / 500 - change!.before.count / 490, 10);
      expect([accepted.thisSeason.at(-1)!.soFar, accepted.lastSeason.at(-1)!.soFar]).toEqual([90, 104]);
      expect(accepted.lastSeason[0].day.slice(0, 4)).toBe(accepted.thisSeason[0].day.slice(0, 4));
      expect(await seasonOf("season=2027")).toMatchObject({ change: null, accepted: { lastSeason: [] } });
    });

    it("applies every filter to every figure", async () => {
      const ece = await seasonOf("branch=ECE");
      expect(ece.funnel[0].count).toBe(140);
      expect(ece.byBranch.map(({ branch }) => branch)).toEqual(["ECE"]);
      expect(ece.funnel[5].count).toBe(MADE[2028].totals.byBranch.ECE.placed);
      expect((await seasonOf("branch=OTHER")).funnel[0].count).toBe(0);
      expect((await seasonOf("season=UNKNOWN")).people.map(({ name }) => name)).toEqual(["No Year"]);

      const jobs = MADE[2028].jobs.filter(({ companyId, role }) => companyId === "c1" && role === "SDE").map(({ id }) => id);
      const sent = MADE[2028].shortlists.filter(({ jobId }) => jobs.includes(jobId));
      const outcomes = dataOf(await get<OutcomesView>("outcomes", "company=c1&role=SDE"));
      expect(outcomes.sent.count).toBe(sent.length);
      expect(outcomes.byCompany).toMatchObject([{ companyId: "c1", sent: sent.length }]);

      const first = dataOf(await get<OutcomesView>("outcomes", "from=2026-08-01&to=2026-08-31"));
      expect(first.jobs.map(({ id }) => id)).toEqual(MADE[2028].jobs.filter(({ uploadedOn }) => uploadedOn < "2027-09-01").map(({ id }) => id));
    });

    it("puts everyone who was left behind under one reason", async () => {
      const { stops, neverShortlisted, people } = dataOf(await get<LeftBehindView>("left-behind"));
      const ids = stops.flatMap(({ studentIds }) => studentIds);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.toSorted()).toEqual(neverShortlisted.studentIds.toSorted());
      expect(people).toHaveLength(ids.length);
      const { NO_RESUME, RANKED_BELOW, CORE_MISSING } = MADE[2028].totals.leftBehind;
      const count = (name: string) => stops.find(({ stop: one }) => one === name)!.count;
      expect([count("NO_RESUME"), count("RANKED_BELOW")]).toEqual([NO_RESUME, RANKED_BELOW]);
      expect(count("SKILL_MISSING")).toBeGreaterThanOrEqual(CORE_MISSING);
      const near = stops.find(({ stop: one }) => one === "RANKED_BELOW")!;
      expect(near.students[0]).toMatchObject({ best: { group: expect.stringMatching(/STRONG|GOOD/), score: expect.any(Number), job: { company: expect.any(String) } } });
    });

    it("compares what jobs ask for with what resumes in use show", async () => {
      const { skills, summary } = dataOf(await get<SkillsView>("skills"));
      const sql = skills.find(({ skill }) => skill === "sql")!;
      const having = await db.collection("proofItems").distinct("studentId", { "skills.name": "sql", "skills.use": "USED", studentId: { $regex: `^${userId("2028-").slice(0, 10)}` } });
      expect(sql.label).toBe("SQL");
      expect(sql.withProof.studentIds.toSorted()).toEqual(having.toSorted());
      expect(summary).toMatch(/is the widest gap: \d+ of 24 jobs/);
    });

    it("counts what was sent, by group and reason", async () => {
      const found = dataOf(await get<OutcomesView>("outcomes"));
      const { sent, offers, stoppedBy } = MADE[2028].totals;
      expect([found.sent.count, found.offers.count]).toEqual([sent, offers]);
      expect(found.withoutOffer.byReason.find(({ reason }) => reason === "TEST")!.entryIds).toHaveLength(stoppedBy.TEST);
      expect(found.entries.map(({ id }) => id).toSorted()).toEqual(found.sent.entryIds.toSorted());
    });

    it("keeps a placed student who then turned off availability, and drops others who did", async () => {
      const users = db.collection("users");
      const placed = MADE[2028].shortlists.find(({ stage }) => stage === "ACCEPTED")!.studentId;
      const unplaced = MADE[2028].students.find(({ resumeReadyOn }) => !resumeReadyOn)!.id;
      const ids = [placed, unplaced].map((id) => new ObjectId(userId(id)));
      await users.updateMany({ _id: { $in: ids } }, { $set: { availableForPlacement: false } });
      const { kpis } = await seasonOf();
      await users.updateMany({ _id: { $in: ids } }, { $set: { availableForPlacement: true } });
      expect(kpis.placed).toMatchObject({ count: 90, total: 499 });
    });

    it("answers in under a second", async () => {
      const times: Record<string, number> = {};
      for (const view of ["season", "left-behind", "skills", "outcomes"]) {
        const runs = [];
        for (let turn = 0; turn < 3; turn += 1) {
          const started = performance.now();
          const answer = await get(view);
          runs.push(performance.now() - started);
          dataOf(answer);
        }
        times[view] = Math.round(Math.max(...runs));
      }
      process.stdout.write(`Slowest of 3, in ms, with 500 students and 24 jobs a season: ${JSON.stringify(times)}\n`);
      for (const time of Object.values(times)) expect(time).toBeLessThan(1_000);
    });
  });

  it("refuses unknown pages, wrong filters and other people", async () => {
    expect(codeOf(await get("forecast"))).toEqual([404, "NOT_FOUND"]);
    for (const query of ["season=next", "branch=Magic", "role=BOSS", "from=yesterday", "from=2026-09-02&to=2026-09-01", "season[$ne]=1&season=x"]) {
      expect(codeOf(await get("season", query))).toEqual([400, "INVALID"]);
    }
    signedIn.user = { ...officer, role: "STUDENT" };
    expect(codeOf(await get("season"))).toEqual([403, "FORBIDDEN"]);
    signedIn.user = null;
    expect(codeOf(await get("season"))).toEqual([401, "UNAUTHENTICATED"]);
  });
});
