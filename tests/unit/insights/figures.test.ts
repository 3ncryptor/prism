import { cgpaBand, sortBranches } from "@/lib/insights/bands";
import { countByBranch, countFunnel, describeFunnel, firstAcceptances, furthestSteps, moveYears, trendOf } from "@/lib/insights/funnel";
import { per10, seasonKpis } from "@/lib/insights/kpis";
import { findLeftBehind, skillGap } from "@/lib/insights/leftBehind";
import { countPlacements } from "@/lib/insights/placements";
import { countOutcomes, describeOutcomes } from "@/lib/insights/outcomes";
import type { SeasonEntry, SeasonRecords } from "@/lib/insights/records";
import { compareSeasons } from "@/lib/insights/seasonChange";
import { shareOf } from "@/lib/insights/share";
import { adviceFor, findSkillGaps } from "@/lib/insights/skillGaps";
import { itemsOf, MADE, marksOf, recordsOf, skillName, type MadeSeason } from "../../helpers/madeSeason";

const SEASONS = Object.values(MADE);
const NOBODY: SeasonRecords = { season: 2028, students: [], jobs: [], results: [], entries: [] };
const student = (id: string, fields: Partial<SeasonRecords["students"][number]> = {}) =>
  ({ id, name: id, email: `${id}@x`, branch: "CSE", cgpa: 8, roles: ["SDE"], isCounted: true, ...fields }) as SeasonRecords["students"][number];
const entry = (id: string, fields: Partial<SeasonEntry> = {}): SeasonEntry => ({
  id, studentId: id, jobId: "j", stage: "SENT", stoppedBy: null, stageDates: {}, sentGroup: "STRONG", lakhs: null, createdAt: new Date(0), ...fields,
});
const job = (id: string, fields: Partial<SeasonRecords["jobs"][number]> = {}) =>
  ({ id, title: id, companyId: "c", company: "Acme", role: "SDE", createdAt: new Date(0), runId: "r", usesAi: true, items: [], ...fields }) as SeasonRecords["jobs"][number];

describe.each(SEASONS)("the made-up season $season has the totals its generator counted", (made: MadeSeason) => {
  const records = recordsOf(made);
  const steps = furthestSteps(records);
  const { totals } = made;

  test("funnel, and what is lost adds up", () => {
    const funnel = countFunnel(steps);
    const { students, resumeReady, eligible, shortlisted, interviewed, placed } = totals.funnel;
    expect(funnel.map(({ count }) => count)).toEqual([students, resumeReady, eligible, shortlisted, interviewed, placed]);
    expect(funnel.every(({ count, studentIds }) => new Set(studentIds).size === count)).toBe(true);
    expect(funnel.reduce((all, { lost }) => all + lost.count, 0) + placed).toBe(students);
  });

  test("by branch", () => {
    const rows = countByBranch(records, steps);
    expect(rows.map(({ branch }) => branch)).toEqual(["CSE", "IT", "ECE", "ME"]);
    for (const { branch, steps: cells } of rows) {
      const { students, resumeReady, eligible, shortlisted, interviewed, placed } = totals.byBranch[branch as "CSE"];
      expect(Object.values(cells).map(({ count }) => count)).toEqual([students, resumeReady, eligible, shortlisted, interviewed, placed]);
    }
  });

  test("outcomes", () => {
    const figures = countOutcomes(records);
    expect([figures.sent.count, figures.offers.count]).toEqual([totals.sent, totals.offers]);
    expect(Object.fromEntries(figures.withoutOffer.byReason.map(({ reason, count }) => [reason, count]))).toEqual(totals.stoppedBy);
    const { reasonMissing, stillWaiting, count } = figures.withoutOffer;
    expect(reasonMissing.count + stillWaiting.count).toBe(totals.reasonMissing);
    expect(count).toBe(totals.sent - totals.offers);
    for (const rows of [figures.byGroup, figures.byCompany]) expect(rows.reduce((all, { sent }) => all + sent, 0)).toBe(totals.sent);
  });

  test("left behind: each student once, under what the generator says stopped them", () => {
    const found = findLeftBehind(records);
    const studentOf = new Map(made.students.map((one) => [one.id, one]));
    const items = new Map(made.jobs.map((one) => [one.id, itemsOf(one)]));
    const stops = found.map(({ stop, best, studentId }) => {
      if (stop !== "SKILLS" || !best) return stop;
      const core = items.get(best.jobId)!.filter((item) => item.core);
      const gap = skillGap(core, marksOf(core, studentOf.get(studentId)!));
      return gap === null ? "CORE_SHOWN" : gap === "LISTED" ? "ONLY_LISTED" : "SKILL_MISSING";
    });
    const count = (stop: string) => stops.filter((one) => one === stop).length;
    const { CORE_MISSING, NEEDS_A_LOOK, NO_CUTOFF_MET, NO_RESUME, ONLY_LISTED, RANKED_BELOW } = totals.leftBehind;
    // The generator counts someone who shows every core skill under ONLY_LISTED. Prism looks at the other skills then.
    const onlyListed = count("ONLY_LISTED") + count("CORE_SHOWN");
    expect([count("SKILL_MISSING"), count("NEEDS_LOOK"), count("NO_RULE_MET"), count("NO_RESUME"), onlyListed, count("RANKED_BELOW"), count("NOT_COMPARED")])
      .toEqual([CORE_MISSING, NEEDS_A_LOOK, NO_CUTOFF_MET, NO_RESUME, ONLY_LISTED, RANKED_BELOW, 0]);
    expect(found).toHaveLength(seasonKpis(records).neverShortlisted.count);
  });
});

test("the change between the seasons is exactly mix plus rate, and finds both planted causes", () => {
  const change = compareSeasons(recordsOf(MADE[2028]), recordsOf(MADE[2027]), "2027-07-31")!;
  expect(change.before).toMatchObject({ count: 104, total: 490 });
  expect(change.after).toMatchObject({ count: 90, total: 500 });
  expect(change.mix + change.rate).toBeCloseTo(90 / 500 - 104 / 490, 12);
  expect(change.mix).toBeLessThan(0);
  expect(change.parts.find(({ branch }) => branch === "ECE")!.rate).toBeLessThan(0);
  // Early in both seasons, only the offers up to that day count.
  const early = compareSeasons(recordsOf(MADE[2028]), recordsOf(MADE[2027]), "2026-09-20")!;
  expect(early.before.count).toBe(trendOf(firstAcceptances(recordsOf(MADE[2027])), 1).findLast(({ day }) => day <= "2026-09-20")!.soFar);
  expect(compareSeasons(recordsOf(MADE[2028]), { ...NOBODY, season: 2027 }, "2026-12-01")).toBeNull();
});

test("an empty season has figures, not errors", () => {
  const funnel = countFunnel(furthestSteps(NOBODY));
  expect(funnel.every(({ count, lost }) => count === 0 && lost.count === 0)).toBe(true);
  expect(describeFunnel(funnel)).toBe("No students match these filters.");
  expect(seasonKpis(NOBODY)).toMatchObject({ placed: { share: null }, daysToShortlist: { days: null, jobs: 0 }, offersPer10: { per10: null } });
  expect(describeOutcomes(countOutcomes(NOBODY))).toContain("Nothing was sent yet");
  expect(findSkillGaps(NOBODY, [])).toEqual({ gaps: [], leftOut: 0 });
});

test("a later step counts as every earlier one, also when the resume is gone", () => {
  const records = { ...NOBODY, students: [student("a", { roles: [] }), student("b", { isCounted: false })], entries: [entry("a", { stage: "ACCEPTED" })] };
  expect(countFunnel(furthestSteps(records)).map(({ count }) => count)).toEqual([1, 1, 1, 1, 1, 1]);
});

test("a job found outside Prism counts as placed, and not as never shortlisted", () => {
  const records = { ...NOBODY, students: [student("a", { placedByHandOn: new Date("2027-01-05T06:00:00Z") }), student("b")], entries: [entry("b")] };
  expect(seasonKpis(records)).toMatchObject({ placed: { count: 1, studentIds: ["a"] }, neverShortlisted: { count: 0 } });
  expect(countFunnel(furthestSteps(records)).at(-1)).toMatchObject({ step: "PLACED", studentIds: ["a"] });
  expect([...firstAcceptances(records)]).toEqual([["a", "2027-01-05"]]);
});

test("the sentence names the largest loss", () => {
  const steps = new Map([["a", "RESUME_READY"], ["b", "RESUME_READY"], ["c", "PLACED"], ["d", "STUDENTS"]] as const);
  expect(describeFunnel(countFunnel(steps))).toBe('Most students are lost between "resume ready" and "eligible for a job": 2 of 4.');
});

test("small groups get a count and no percentage", () => {
  expect(shareOf(3, 9)).toEqual({ count: 3, total: 9, share: null, range: null });
  expect(shareOf(5, 10)).toMatchObject({ share: 0.5, range: { low: expect.any(Number) } });
  expect(per10(Array.from({ length: 9 }, (_, n) => entry(`${n}`)))).toMatchObject({ sent: 9, per10: null, range: null });
  const { per10: rate, range } = per10([...Array(10)].map((_, n) => entry(`${n}`, { stage: n < 4 ? "OFFER" : "SENT" })));
  expect([rate, range!.low < 4, range!.high > 4]).toEqual([4, true, true]);
});

test("days to shortlist runs from the upload to the first day someone was sent", () => {
  const day = (n: number) => new Date(Date.UTC(2026, 8, n));
  const jobs = [job("j", { createdAt: day(1) }), job("k", { createdAt: day(1) }), job("unsent")];
  const entries = [
    entry("a", { stageDates: { SENT: day(5) } }), entry("b", { stageDates: { SENT: day(3) } }), entry("c", { jobId: "k", stageDates: { SENT: day(5) } }),
  ];
  expect(seasonKpis({ ...NOBODY, jobs, entries }).daysToShortlist).toEqual({ days: 3, jobs: 2 });
});

test("a missing reason is not the same as still waiting", () => {
  const entries = [entry("a", { stage: "INTERVIEWED" }), entry("b"), entry("c", { jobId: "k" }), entry("d", { stoppedBy: "TEST" })];
  const { withoutOffer } = countOutcomes({ ...NOBODY, jobs: [job("j"), job("k")], entries });
  expect(withoutOffer.reasonMissing.entryIds).toEqual(["b"]);
  expect(withoutOffer.stillWaiting.entryIds).toEqual(["a", "c"]);
});

test("a difference between the groups is claimed only when luck is unlikely", () => {
  const sent = (group: "STRONG" | "GOOD", offers: number, total: number) =>
    [...Array(total)].map((_, n) => entry(`${group}${n}`, { sentGroup: group, stage: n < offers ? "OFFER" : "SENT" }));
  const say = (entries: SeasonEntry[]) => describeOutcomes(countOutcomes({ ...NOBODY, jobs: [job("j")], entries }));
  expect(say([...sent("STRONG", 40, 100), ...sent("GOOD", 10, 100)])).toContain("Strong students get offers more often");
  expect(say([...sent("STRONG", 10, 100), ...sent("GOOD", 40, 100)])).toContain("need a check");
  expect(say([...sent("STRONG", 22, 100), ...sent("GOOD", 20, 100)])).toContain("No clear difference");
  expect(say([...sent("STRONG", 3, 5), ...sent("GOOD", 0, 5)])).toContain("Too few");
});

describe("left behind", () => {
  const result = (studentId: string, group: string, position: number | null, jobId = "j", score = 60) => ({ studentId, jobId, group, position, score }) as SeasonRecords["results"][number];
  test("counts the places behind the last one listed, and leaves out who was added against Prism's group", () => {
    const records = {
      ...NOBODY,
      students: ["a", "b", "odd", "c", "ahead", "new"].map((id) => student(id)),
      results: [result("ahead", "STRONG", 1), result("a", "STRONG", 2), result("b", "GOOD", 5), result("odd", "FEW", 40), result("c", "GOOD", 9)],
      entries: [entry("a"), entry("b"), entry("odd")],
    };
    expect(findLeftBehind(records).map(({ studentId, stop, placesBehind }) => [studentId, stop, placesBehind])).toEqual([
      ["c", "RANKED_BELOW", 4], ["ahead", "RANKED_BELOW", null], ["new", "NOT_COMPARED", null],
    ]);
  });

  test("tells a skill that is only listed from one that is missing", () => {
    const items = itemsOf({ ...MADE[2028].jobs[0], coreSkills: ["Python", "SQL"], otherSkills: ["Docker"] } as MadeSeason["jobs"][number]);
    const gap = (skills: object) => skillGap(items, marksOf(items, { ...MADE[2028].students[0], skills } as MadeSeason["students"][number]));
    expect(gap({ Python: "USED", SQL: "LISTED" })).toBe("LISTED");
    expect(gap({ Python: "LISTED" })).toBe("MISSING");
    expect(gap({ Python: "USED", SQL: "USED" })).toBe("MISSING");
    expect(gap({ Python: "USED", SQL: "USED", Docker: "USED" })).toBeNull();
    expect(gap({ Python: "USED", SQL: "USED", Docker: "LISTED" })).toBe("LISTED");
    expect(skillGap(items, [])).toBe("MISSING");
  });
});

describe("skills", () => {
  const made = MADE[2028];
  const records = recordsOf(made);
  const uses = made.students.flatMap(({ id, skills }) => Object.entries(skills).map(([skill, use]) => ({ studentId: id, skill: skillName(skill), use: use as "USED" | "LISTED" })));

  test("counts jobs, proof and listings as the season file has them", () => {
    const { gaps } = findSkillGaps(records, uses);
    const having = (use: string) => made.students.filter(({ skills }) => (skills as Record<string, string>).SQL === use).length;
    const sql = gaps.find(({ skill }) => skill === "sql")!;
    expect(sql.jobs.count).toBe(made.jobs.filter(({ coreSkills, otherSkills }) => [...coreSkills, ...otherSkills].includes("SQL")).length);
    expect([sql.withProof.count, sql.onlyListed.count, sql.withProof.total]).toEqual([having("USED"), having("LISTED"), 500]);
    expect(sql.byBranch.reduce((all, { count }) => all + count, 0)).toBe(sql.withProof.count);
    expect(gaps.map(({ jobs }) => jobs.count)).toEqual(gaps.map(({ jobs }) => jobs.count).toSorted((a, b) => b - a));
  });

  test("says when another skill would do as well", () => {
    const item = { id: "x", kind: "MUST" as const, core: true, skills: ["react", "vue"], anyOf: true };
    const jobs = [job("j", { items: [item] }), job("k", { items: [item, { ...item, skills: ["react"], anyOf: false }] })];
    expect(findSkillGaps({ ...NOBODY, jobs }, []).gaps.map(({ skill, jobs: { count, asChoice } }) => [skill, count, asChoice])).toEqual([["react", 2, 1], ["vue", 2, 2]]);
  });

  test("advises training when few even list it", () => {
    expect([adviceFor(42, 96, 500), adviceFor(9, 51, 500), adviceFor(203, 98, 500), adviceFor(1, 1, 5)]).toEqual(["RESUME_HELP", "TRAINING", "NO_GAP", null]);
  });
});

test("bands, branches and days", () => {
  expect([6.4, 6.5, 7.49, 7.5, 8.5, 10].map(cgpaBand)).toEqual(["UNDER_6_5", "6_5_TO_7_5", "6_5_TO_7_5", "7_5_TO_8_5", "8_5_AND_UP", "8_5_AND_UP"]);
  expect(sortBranches(["UNKNOWN", "Textile", "ME", "CSE", "ME"])).toEqual(["CSE", "ME", "Textile", "UNKNOWN"]);
  expect([moveYears("2028-02-29", -1), moveYears("2027-12-31", 1)]).toEqual(["2027-02-28", "2028-12-31"]);
});

describe("placements", () => {
  const records: SeasonRecords = {
    ...NOBODY,
    students: [
      student("a", { cgpa: 5.9 }), student("b", { cgpa: 6 }), student("c", { cgpa: 9.4 }), student("d", { cgpa: null }),
      student("e", { placedByHandOn: new Date(0), foundOutside: { company: "Orbit", lakhs: 40 } }), student("gone", { isCounted: false }),
    ],
    jobs: [job("j")],
    entries: [
      entry("a", { stage: "ACCEPTED", lakhs: 6 }), entry("b", { stage: "ACCEPTED", lakhs: null }), entry("c", { stage: "INTERVIEWED" }),
      entry("d", { stage: "SENT", stoppedBy: "TEST" }),
    ],
  };
  const { standing, packages, byCgpa, hires } = countPlacements(records);

  test("everyone counted is in exactly one place, and someone stopped is in no process", () => {
    expect([standing.placed.studentIds, standing.inProcess.studentIds, standing.notPlaced.studentIds]).toEqual([["a", "b", "e"], ["c"], ["d"]]);
  });

  test("a very large package stays in the last bin, which has no end", () => {
    expect(packages.bins).toHaveLength(8);
    expect(packages.bins[0]).toMatchObject({ from: 6, to: 9, studentIds: ["a"] });
    expect(packages.bins[7]).toMatchObject({ from: 27, to: null, studentIds: ["e"] });
    expect(packages).toMatchObject({ median: 23, unknown: { studentIds: ["b"] } });
  });

  test("a band starts at its first number, and a missing CGPA is unknown, not zero", () => {
    expect(byCgpa.bins.map(({ count, placed }) => [count, placed.count])).toEqual([[1, 1], [1, 1], [0, 0], [0, 0], [0, 0], [1, 1], [0, 0], [1, 0]]);
    expect(byCgpa.unknown.studentIds).toEqual(["d"]);
  });

  test("hires hold jobs found outside Prism too", () => {
    expect(hires.map(({ company, count }) => [company, count])).toEqual([["Acme", 2], ["Orbit", 1]]);
  });

  test("nobody placed gives empty charts, not an error", () => {
    expect(countPlacements(NOBODY)).toMatchObject({ packages: { bins: [], median: null }, hires: [] });
  });
});
