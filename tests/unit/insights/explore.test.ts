import { explain } from "@/lib/insights/explain";
import { entryFacts, leaveOut } from "@/lib/insights/facts";
import { ALLOWED, listCounted, MEASURES, NONE, type Measure, type Show, type Split } from "@/lib/insights/measures";
import { sentEntries } from "@/lib/insights/outcomes";
import { buildTable, keepOnly, openCell } from "@/lib/insights/table";
import { explainInputSchema, exploreInputSchema } from "@/lib/schemas/insights";
import { itemsOf, MADE, marksOf, recordsOf, skillName } from "../../helpers/madeSeason";

const made = MADE[2028];
const records = recordsOf(made);
const skills = made.students.flatMap(({ id, skills: own }) => Object.entries(own).map(([skill, use]) => ({ studentId: id, skill: skillName(skill), use: use as "USED" | "LISTED" })));
const counted = (measure: Measure, show: Show = "ALL") => listCounted(measure, show, records, skills);

const QUESTIONS = MEASURES.flatMap((measure) =>
  ALLOWED[measure].shows.flatMap((show) =>
    ALLOWED[measure].splits.flatMap((rows) => [null, ...ALLOWED[measure].splits].filter((columns) => columns !== rows).map((columns) => ({ measure, show, rows, columns }))),
  ),
);

test("every possible table opens exactly what it counts, and adds up when nothing overlaps", () => {
  expect(QUESTIONS.length).toBeGreaterThan(500);
  const cache = new Map<string, ReturnType<typeof counted>>();
  for (const { measure, show, rows, columns } of QUESTIONS) {
    const key = `${measure} ${show}`;
    const all = cache.get(key) ?? counted(measure, show);
    cache.set(key, all);
    const table = buildTable(all, rows, columns);
    const opened = (row: string | null, column: string | null) => {
      const inside = openCell(all, rows, columns, { row, column });
      return [inside.filter(({ isMatch }) => isMatch).length, inside.length];
    };
    expect(opened(null, null)).toEqual([table.total.count, table.total.total]);
    const [row] = table.rows;
    expect(opened(row.key, null)).toEqual([row.total.count, row.total.total]);
    if (columns) {
      const last = table.columns.length - 1;
      const cell = table.cells[0][last];
      expect(opened(row.key, table.columns[last].key)).toEqual([cell.count, cell.total]);
    }
    if (!table.overlaps.rows && table.leftOut.rows === 0) {
      expect(table.rows.reduce((sum, { total }) => sum + total.total, 0)).toBe(table.total.total);
    }
  }
});

test("a table equals a count straight from the file", () => {
  const table = buildTable(counted("STUDENTS", "PLACED"), "BRANCH", "CGPA");
  expect(table.rows.map(({ key, total }) => [key, total.count, total.total])).toEqual([["CSE", 53, 190], ["IT", 20, 100], ["ECE", 14, 140], ["ME", 3, 70]]);
  expect(table.columns.map(({ key }) => key)).toEqual(["UNDER_6_5", "6_5_TO_7_5", "7_5_TO_8_5", "8_5_AND_UP", "UNKNOWN"]);
  const wanted = made.students.filter(({ branch, cgpa }) => branch === "CSE" && cgpa !== null && cgpa >= 8.5);
  expect(table.cells[0][3].total).toBe(wanted.length);
  expect(buildTable(counted("OFFERS"), "MONTH", null).total.count).toBe(made.totals.offers);
  const reasons = buildTable(counted("ENTRIES"), "REASON", null).rows.map(({ key, total }) => [key, total.count]);
  expect(Object.fromEntries(reasons)).toMatchObject(made.totals.stoppedBy);
});

test("a student with several skills is in several rows, and the total still counts them once", () => {
  const table = buildTable(counted("STUDENTS"), "SKILL", null);
  expect(table.overlaps).toEqual({ rows: true, columns: false });
  expect(table.total.count).toBe(500);
  expect(table.rows.at(-1)!.key).toBe(NONE);
});

test("shows the largest parts when there are too many, and says how many are missing", () => {
  const all = Array.from({ length: 60 }, (_, n) => ({ studentId: `${n}`, isMatch: true, parts: { JOB: n < 55 ? [`job ${n}`] : ["big"] } }));
  const table = buildTable(all, "JOB", null);
  expect([table.rows.length, table.rows[0].key, table.leftOut.rows, table.total.count]).toEqual([50, "big", 6, 60]);
});

test("filters keep what is in any chosen part", () => {
  const some = keepOnly(counted("STUDENTS"), { BRANCH: ["ME", "IT"], CGPA: ["UNKNOWN"] });
  expect(some).toHaveLength(made.students.filter(({ branch, cgpa }) => ["ME", "IT"].includes(branch) && cgpa === null).length);
  expect(keepOnly(counted("STUDENTS"), { BRANCH: ["$ne"] })).toEqual([]);
});

test("explaining who the test stopped finds the planted causes in the marks, and does not blame CGPA", () => {
  const studentOf = new Map(records.students.map((one) => [one.id, one]));
  const madeOf = new Map(made.students.map((one) => [one.id, one]));
  const jobOf = new Map(records.jobs.map((one) => [one.id, one]));
  const itemOf = new Map(made.jobs.map((one) => [one.id, itemsOf(one)]));
  const read = sentEntries(records).map((entry) => ({
    isStopped: entry.stoppedBy === "TEST",
    facts: entryFacts(entry, studentOf.get(entry.studentId)!, jobOf.get(entry.jobId)!, marksOf(itemOf.get(entry.jobId)!, madeOf.get(entry.studentId)!)),
  }));
  const side = (isStopped: boolean) => read.filter((one) => one.isStopped === isStopped).map(({ facts }) => facts);
  const found = explain(side(true), side(false))!;
  const verdict = (fact: string, value: string) => found.find((one) => one.fact === fact && one.value === value)?.verdict;
  expect([verdict("BRANCH", "ECE"), verdict("CORE_ONLY_LISTED", "yes")]).toEqual(["LIKELY", "LIKELY"]);
  expect(found.filter(({ fact }) => fact === "CGPA").every((one) => one.verdict !== "LIKELY")).toBe(true);
});

test("a fact the group was chosen by can be left out, with all its roles", () => {
  expect(leaveOut({ BRANCH: "ECE", "RESUME_ROLE:SDE": "yes", CGPA: null }, ["BRANCH", "RESUME_ROLE"])).toEqual({ CGPA: null });
});

const ask = (fields: object) => exploreInputSchema.safeParse({ measure: "STUDENTS", rows: "BRANCH", ...fields }).success;
test("accepts only what is on the lists", () => {
  expect(ask({})).toBe(true);
  expect(ask({ columns: "CGPA", show: "PLACED", only: { SKILL: ["python"] }, hasResume: true, season: 2028, cell: { row: "CSE", column: null } })).toBe(true);
  const wrong: object[] = [
    { measure: "users" }, { rows: "passwordHash" }, { rows: "email" }, { rows: "GENDER" }, { columns: "BRANCH" }, { show: "OFFER" }, { rows: "REASON" },
    { only: { $where: ["1"] } }, { only: { REASON: ["TEST"] } }, { only: { CGPA: [{ $gt: 1 }] } }, { only: { CGPA: [] } }, { cell: { row: { $ne: 1 }, column: null } },
    { from: "2026-09-02", to: "2026-09-01" },
  ];
  for (const fields of wrong) expect([fields, ask(fields)]).toEqual([fields, false]);
  expect(explainInputSchema.safeParse({ unit: "STUDENTS", ids: ["a"], leaveOut: ["GENDER"] }).success).toBe(false);
});

test("no split and no fact is about gender, religion, caste, region or a name", () => {
  const all: Split[] = MEASURES.flatMap((measure) => [...ALLOWED[measure].splits]);
  expect([...new Set(all)].toSorted()).toEqual(["BRANCH", "CGPA", "COMPANY", "GROUP", "JOB", "MONTH", "REASON", "ROLE", "SKILL", "STAGE"]);
});
