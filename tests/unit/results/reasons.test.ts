import { failedRules, reasonsToLook } from "@/lib/results/reasons";
import { coreWords, ruleWords } from "@/lib/results/words";
import type { Rule } from "@/lib/schemas/checklist";

const RULES: Rule[] = [
  { type: "MIN_CGPA", value: 8, blocking: true },
  { type: "BRANCH", anyOf: ["CSE", "IT", "ECE"], blocking: true },
  { type: "BATCH", anyOf: [2027], blocking: false },
  { type: "MIN_EXPERIENCE_MONTHS", value: 1, blocking: true },
];
const plain = { group: "GOOD", score: 60, rules: [], notes: [], resumes: [], resumeId: "r" } as const;
const look = (fields: object, isDone = true) => reasonsToLook({ ...plain, ...fields } as never, RULES, isDone);

it("writes rules as a person would", () => {
  expect(RULES.map(ruleWords)).toEqual([
    "a CGPA of 8 or more", "the branch CSE, IT or ECE", "graduation in 2027", "1 month of experience",
  ]);
});

it("names only the rules that shut the student out", () => {
  const checks = [
    { rule: "MIN_CGPA", result: "FAIL", blocking: true },
    { rule: "BRANCH", result: "PASS", blocking: true },
    { rule: "BATCH", result: "FAIL", blocking: false },
  ] as const;
  expect(failedRules([...checks], RULES)).toEqual(["a CGPA of 8 or more"]);
});

describe("reasonsToLook", () => {
  it("has nothing to say about an ordinary result", () => expect(look({})).toEqual([]));

  it("explains an unknown fact and each note", () => {
    const [fact, hidden] = look({ rules: [{ rule: "MIN_CGPA", result: "UNKNOWN", blocking: true }], notes: ["HIDDEN_TEXT"] });
    expect(fact).toBe("CGPA is not known. This job asks for a CGPA of 8 or more. Unknown never counts as a no.");
    expect(hidden).toContain("text that people can't see");
  });

  it("says that AI had no time to read it, but only once the run is over", () => {
    const resumes = [{ resume: { resumeId: "r", role: null }, state: "WAITING" }];
    expect(look({ resumes })).toEqual([expect.stringContaining("before AI read")]);
    expect(look({ resumes }, false)).toEqual([]);
  });

  it("says when nothing can be checked without AI", () => {
    expect(look({ group: "NEEDS_LOOK", score: null })).toEqual([expect.stringContaining("without AI")]);
  });
});

it("never hides that a core requirement was not checked", () => {
  expect(coreWords({ used: 2, total: 2, unchecked: 0 })).toBe("2 of 2");
  expect(coreWords({ used: 1, total: 2, unchecked: 1 })).toBe("1 of 2, 1 not checked");
});
