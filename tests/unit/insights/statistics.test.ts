import season2027 from "@/ai/evals/data/made/seasons/season-2027.json";
import season2028 from "@/ai/evals/data/made/seasons/season-2028.json";
import { adjustForMany, chanceOfLuck, explain, type Facts } from "@/lib/insights/explain";
import { likelyRange } from "@/lib/insights/interval";
import { splitChange, type Part } from "@/lib/insights/mixAndRate";

type Season = typeof season2027 | typeof season2028;

describe("likelyRange", () => {
  // Worked values from Newcombe (1998), Statistics in Medicine 17, table I, method 3.
  test.each([
    [81, 263, 0.2553, 0.3662],
    [15, 148, 0.0624, 0.1605],
    [0, 20, 0, 0.1611],
    [1, 29, 0.0061, 0.1718],
  ])("%i of %i", (count, total, low, high) => {
    expect(likelyRange(count, total).low).toBeCloseTo(low, 4);
    expect(likelyRange(count, total).high).toBeCloseTo(high, 4);
  });

  test("says nothing when there is no data", () => {
    expect(likelyRange(0, 0)).toEqual({ low: 0, high: 1 });
  });

  test("refuses more than all", () => {
    expect(() => likelyRange(3, 2)).toThrow(RangeError);
  });
});

describe("splitChange", () => {
  const part = (name: string, total: number, count: number): Part => ({ name, total, count });

  test("only the batch changed", () => {
    // CSE stays at 50% and ME at 10%, but CSE falls from 80 to 20 of 100 students.
    const change = splitChange([part("CSE", 80, 40), part("ME", 20, 2)], [part("CSE", 20, 10), part("ME", 80, 8)]);
    expect(change?.rate).toBeCloseTo(0);
    expect(change?.mix).toBeCloseTo(0.18 - 0.42);
  });

  test("only the results changed", () => {
    const change = splitChange([part("CSE", 50, 25), part("ME", 50, 5)], [part("CSE", 50, 15), part("ME", 50, 5)]);
    expect(change?.mix).toBeCloseTo(0);
    expect(change?.rate).toBeCloseTo(-0.1);
    expect(change?.parts.find(({ name }) => name === "CSE")?.rate).toBeCloseTo(-0.1);
  });

  test("a branch that is new this season only changes the mix", () => {
    const change = splitChange([part("CSE", 10, 5)], [part("CSE", 10, 5), part("AI", 10, 10)]);
    expect(change?.rate).toBeCloseTo(0);
    expect(change?.mix).toBeCloseTo(0.25);
  });

  test("a season without students can't be compared", () => {
    expect(splitChange([], [part("CSE", 10, 5)])).toBeNull();
  });

  test("the two made-up seasons: fewer CSE and IT students, and the parts add up", () => {
    const parts = (season: Season) =>
      Object.entries(season.totals.byBranch).map(([name, { students, placed }]) => part(name, students, placed));
    const change = splitChange(parts(season2027), parts(season2028))!;
    expect(change.mix + change.rate).toBeCloseTo(change.after - change.before);
    expect(change.mix).toBeLessThan(0);
  });
});

describe("chanceOfLuck", () => {
  test("Fisher's tea test: 3 of 4 against 1 of 4", () => {
    expect(chanceOfLuck(3, 4, 1, 4)).toBeCloseTo(0.4857, 4);
  });

  test("a table with a known two-sided answer", () => {
    expect(chanceOfLuck(1, 10, 11, 14)).toBeCloseTo(0.002759, 6);
  });
});

test("adjustForMany gives the known Benjamini-Hochberg values, in the order they came", () => {
  const adjusted = adjustForMany([0.04, 0.01, 0.03, 0.02]);
  [0.04, 0.04, 0.04, 0.04].forEach((value, index) => expect(adjusted[index]).toBeCloseTo(value));
  expect(adjustForMany([0.01, 0.5])[0]).toBeCloseTo(0.02);
});

describe("explain", () => {
  const band = (cgpa: number) => (cgpa < 7.5 ? "under 7.5" : "7.5 and up");

  /** Everyone sent to a company, split by whether the test stopped them. */
  function sent(season: Season): { stopped: Facts[]; others: Facts[] } {
    const students = new Map(season.students.map((student) => [student.id, student]));
    const jobs = new Map(season.jobs.map((job) => [job.id, job]));
    const facts = season.shortlists.map(({ studentId, jobId, stoppedBy }) => {
      const { branch, cgpa, skills } = students.get(studentId)!;
      const { role, coreSkills } = jobs.get(jobId)!;
      const use = skills as Record<string, string | undefined>;
      return {
        stoppedBy,
        facts: {
          branch,
          role,
          cgpa: cgpa === null ? null : band(cgpa),
          "only lists a core skill": coreSkills.some((skill) => use[skill] === "LISTED") ? "yes" : "no",
        },
      };
    });
    return {
      stopped: facts.filter((one) => one.stoppedBy === "TEST").map((one) => one.facts),
      others: facts.filter((one) => one.stoppedBy !== "TEST").map((one) => one.facts),
    };
  }

  test("finds both planted causes of failing the 2028 test, and does not blame CGPA", () => {
    const { stopped, others } = sent(season2028);
    const found = explain(stopped, others)!;
    const verdict = (fact: string, value: string) => found.find((one) => one.fact === fact && one.value === value)?.verdict;
    expect(verdict("branch", "ECE")).toBe("LIKELY");
    expect(verdict("only lists a core skill", "yes")).toBe("LIKELY");
    expect(found.find(({ fact }) => fact === "cgpa")?.verdict).toBe("NO");
    expect(found[0].verdict).toBe("LIKELY");
  });

  test("in 2027 it finds the skill, and does not blame ECE", () => {
    const { stopped, others } = sent(season2027);
    const found = explain(stopped, others)!;
    expect(found.find(({ fact }) => fact === "only lists a core skill")?.verdict).toBe("LIKELY");
    expect(found.find(({ value }) => value === "ECE")?.verdict).toBe("NO");
  });

  test("a small group gets no explanation", () => {
    expect(explain([{ branch: "ECE" }], Array(50).fill({ branch: "CSE" }))).toBeNull();
  });

  test("an unknown fact is left out, not counted as a difference", () => {
    const group = [...Array(10).fill({ cgpa: null }), ...Array(10).fill({ cgpa: "high" })];
    const others = [...Array(10).fill({ cgpa: "high" }), ...Array(1).fill({ cgpa: "low" })];
    expect(explain(group, others)![0]).toMatchObject({ inGroup: { total: 10 }, verdict: "NO" });
  });
});
