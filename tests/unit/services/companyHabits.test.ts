import type { ChecklistItem, Rule } from "@/lib/schemas/checklist";
import { findHabits as findWith } from "@/lib/services/companyHabits";
import { labelIn, SKILLS } from "@/lib/skills";

const findHabits = (checklists: Parameters<typeof findWith>[0]) => findWith(checklists, labelIn(SKILLS));

function checklist(skills: string[][], cutoff?: number): { items: ChecklistItem[]; rules: Rule[] } {
  const items = skills.map((names, n) => ({
    id: `i${n}`, kind: "MUST" as const, core: false, text: "x", skills: names, anyOf: false,
    acceptEquivalents: [], check: "NEEDS_READING" as const, jdQuote: null,
  }));
  return { items, rules: cutoff === undefined ? [] : [{ type: "MIN_CGPA", value: cutoff, blocking: true }] };
}

describe("findHabits", () => {
  it("needs two jobs with requirements", () => {
    expect(findHabits([checklist([["python"]]), checklist([])])).toBeNull();
  });

  it("counts each skill once per job and leaves out what was asked once", () => {
    const habits = findHabits([
      checklist([["python"], ["python", "sql"]], 8),
      checklist([["python", "docker"]], 7),
      checklist([["sql", "python"], ["react"]]),
    ]);
    expect(habits).toEqual({
      jobs: 3,
      skills: [{ inJobs: 3, labels: ["Python"] }, { inJobs: 2, labels: ["SQL"] }],
      cgpa: { lowest: 7, highest: 8 },
    });
  });

  it("has no cutoff when no job has one", () => {
    expect(findHabits([checklist([["python"]]), checklist([["sql"]])])).toEqual({ jobs: 2, skills: [], cgpa: null });
  });
});
