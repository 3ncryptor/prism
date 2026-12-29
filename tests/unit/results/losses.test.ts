import { countRequirements, findLosses, type CountedResult } from "@/lib/results/losses";
import { writeNote } from "@/lib/services/whyService";
import type { ChecklistItem, Rule } from "@/lib/schemas/checklist";
import type { ItemMark } from "@/lib/schemas/runResult";

const RULES: Rule[] = [
  { type: "MIN_CGPA", value: 8, blocking: true },
  { type: "BRANCH", anyOf: ["CSE"], blocking: true },
  { type: "MIN_EXPERIENCE_MONTHS", value: 6, blocking: false },
];
const fail = (rule: string, blocking = true) => ({ rule, result: "FAIL" as const, blocking });
const result = (studentId: string, group: CountedResult["group"], ...rules: CountedResult["rules"]): CountedResult => ({ studentId, group, rules, marks: [] });

describe("findLosses", () => {
  it("puts every student in exactly one list", () => {
    const results = [
      result("strong", "STRONG", fail("MIN_EXPERIENCE_MONTHS", false)), result("good", "GOOD"), result("partial", "PARTIAL"), result("few", "FEW"),
      result("look", "NEEDS_LOOK"), result("cgpa", "NOT_ELIGIBLE", fail("MIN_CGPA")),
      result("both", "NOT_ELIGIBLE", fail("MIN_CGPA"), fail("BRANCH")),
    ];
    const available = [{ id: "strong", hasResume: true }, { id: "none", hasResume: false }, { id: "late", hasResume: true }];

    expect(findLosses(results, available, RULES)).toEqual({
      noResume: ["none"], notMatched: ["late"],
      byRule: [{ rule: "MIN_CGPA", students: ["cgpa"] }, { rule: "BRANCH", students: [] }],
      severalRules: ["both"], needsLook: ["look"], tooLow: ["partial", "few"], good: ["strong", "good"],
    });
  });

  it("has empty lists for nobody", () => {
    expect(Object.values(findLosses([], [], [])).flat()).toEqual([]);
  });
});

it("counts what resumes show of each requirement, only where there are marks", () => {
  const item: ChecklistItem = { id: "react", kind: "MUST", core: true, text: "React", skills: ["react"], anyOf: false, acceptEquivalents: [], check: "NAMED_SKILL", jdQuote: null };
  const marked = (letter: "b" | "d"): CountedResult => {
    const mark: ItemMark = { itemId: "react", mark: 0.5, chances: { a: 0, b: 0, c: 0, d: 0, e: 0, [letter]: 1 }, basis: "AI", clear: true, proofItemId: null };
    return { ...result(letter, "GOOD"), marks: [mark] };
  };
  const [count] = countRequirements([item], [marked("b"), marked("d"), marked("d"), result("out", "NOT_ELIGIBLE")], 0.6);
  expect(count).toMatchObject({ level: "CORE", answers: { USED: 1, LISTED: 2, NOT_SHOWN: 0 } });
});

describe("writeNote", () => {
  const change = (rule: string, value: number | string, eligible: number) => ({ rule, value, eligible, goodLow: 0, goodHigh: 0 });

  it("says what a lower cutoff and one more branch would do", () => {
    const rules = [change("MIN_CGPA", 7.5, 48), change("MIN_CGPA", 7, 90), change("BRANCH", "IT", 2), change("BRANCH", "ME", 6)];
    expect(writeNote({ eligible: 71, good: 36, rules: RULES, changes: { rules, items: [] } })).toEqual([
      "At CGPA 8, 71 students can apply. At 7.5, 119 could.",
      "If ME students could apply too, that would add 6.",
      "Good matches for the job description: 36 of 71.",
    ]);
  });

  it("says only what is known without the AI service or without rules", () => {
    expect(writeNote({ eligible: 1, good: 0, rules: [], changes: null })).toEqual(["1 student can apply.", "Good matches for the job description: 0 of 1."]);
    expect(writeNote({ eligible: 0, good: 0, rules: [], changes: null })).toEqual(["0 students can apply."]);
  });
});
