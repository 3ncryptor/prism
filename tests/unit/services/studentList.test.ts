import { describeFilter } from "@/app/admin/students/_components/describeFilter";
import { toQuery } from "@/app/admin/students/_components/query";
import type { ProofItem } from "@/lib/schemas/resume";
import { studentFilterSchema } from "@/lib/schemas/studentList";
import { stateOf } from "@/lib/services/studentListService";
import { SHIPPED_SKILLS } from "@/lib/skills";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2027, 0, 30);

const items = (used: string[], listed: string[]): ProofItem[] => [
  {
    resumeVersionId: "v", itemKey: "p", type: "PROJECT", title: "App", text: "", months: null, hasOutcome: false,
    skills: [
      ...used.map((name) => ({ name, use: "USED" as const, quote: name })),
      ...listed.map((name) => ({ name, use: "LISTED" as const, quote: name })),
    ],
  },
];
const state = (used: string[], listed: string[], days: number) =>
  stateOf([{ createdAt: new Date(NOW - days * DAY) }], items(used, listed), SHIPPED_SKILLS, NOW);

describe("the state of a student's resumes", () => {
  it.each([
    ["GOOD", ["python", "docker"], ["java"], 30],
    ["NEW", ["python", "docker"], ["java"], 2],
    ["THIN", ["python"], ["java", "docker"], 30],
    ["THIN", [], [], 2],
  ])("is %s", (expected, used, listed, days) => expect(state(used as string[], listed as string[], days as number)).toBe(expected));

  it("is MISSING without a resume in use", () => expect(stateOf([], [], SHIPPED_SKILLS)).toBe("MISSING"));
});

describe("the filter in the address", () => {
  it("survives a round trip, and leaves out what is not used", () => {
    const filter = studentFilterSchema.parse({ q: " asha ", view: "NO_RESUME", role: "", minCgpa: "7.5", skill: "ci/cd" });
    expect(toQuery(filter)).toBe("q=asha&view=NO_RESUME&skill=ci%2Fcd&minCgpa=7.5");
    expect(studentFilterSchema.parse(Object.fromEntries(new URLSearchParams(toQuery(filter))))).toEqual(filter);
    expect(toQuery(studentFilterSchema.parse({}))).toBe("");
  });

  it("is refused when it holds something else", () => {
    for (const wrong of [{ role: "BOSS" }, { minCgpa: "high" }, { minCgpa: "11" }, { q: ["a", "b"] }, { view: "x" }]) {
      expect(studentFilterSchema.safeParse(wrong).success).toBe(false);
    }
  });

  it("is told in words", () => {
    expect(describeFilter(studentFilterSchema.parse({}))).toBe("");
    expect(describeFilter(studentFilterSchema.parse({ view: "NO_RESUME", role: "AI", branch: "CSE", minCgpa: 8 }))).toBe(
      "no resume, role AI, branch CSE, CGPA from 8",
    );
  });
});
