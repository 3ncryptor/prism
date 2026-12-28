import type { ChecklistItem, Rule } from "@/lib/schemas/checklist";
import type { OwnResult } from "@/lib/schemas/studentResult";
import { describeResult } from "@/lib/services/studentResult";

const item = (text: string): ChecklistItem => ({
  id: text, kind: "MUST", core: false, text, skills: [], anyOf: false, acceptEquivalents: [], check: "NEEDS_READING", jdQuote: null,
});
const mark = (itemId: string, value: number, listed = 0, proofItemId: string | null = null): OwnResult["marks"][number] => ({
  itemId, mark: value, chances: { d: listed }, proofItemId,
});
const fail = (rule: Rule["type"], result: "FAIL" | "UNKNOWN" = "FAIL", blocking = true) => ({ rule, result, blocking });

function describeWith(result: Partial<OwnResult>, items: string[] = [], rules: Rule[] = []) {
  return describeResult({ group: "GOOD", rules: [], marks: [], ...result }, { items: items.map(item), rules }, new Map([["p1", "Canteen app"]]));
}

describe("describeResult", () => {
  it("sorts requirements into shown and what would help", () => {
    const marks = [mark("Python", 0.8, 0, "p1"), mark("Go", 0.5, 0, "gone"), mark("Docker", 0.35, 1), mark("Tests", 0.4, 0.3), mark("SQL", 0)];
    const result = describeWith({ marks }, ["Python", "Go", "Docker", "Tests", "SQL"]);

    expect(result.shown).toEqual([{ text: "Python", where: "Canteen app" }, { text: "Go", where: null }]);
    expect(result.unclear.map(({ items }) => items)).toEqual([["Docker"], ["Tests"], ["SQL"]]);
    expect(result.unclear[0].help).toBe("You listed it. Add where you used it.");
  });

  it("says nothing about a requirement that nobody checked", () => {
    const unchecked = { ...mark("Teamwork", 0), chances: null };
    expect(describeWith({ marks: [unchecked] }, ["Teamwork"])).toMatchObject({ shown: [], unclear: [] });
  });

  it("names every rule that shuts the student out, with its value", () => {
    const rules: Rule[] = [
      { type: "MIN_CGPA", value: 8.5, blocking: true },
      { type: "BRANCH", anyOf: ["CSE", "IT"], blocking: true },
      { type: "BATCH", anyOf: [2027], blocking: true },
      { type: "MIN_EXPERIENCE_MONTHS", value: 1, blocking: true },
    ];
    const all = describeWith({ group: "NOT_ELIGIBLE", rules: rules.map(({ type }) => fail(type)) }, [], rules);
    expect(all.notMet).toEqual([
      "Needs CGPA 8.5 or more",
      "Open to CSE or IT students",
      "Open to students graduating in 2027",
      "Needs 1 month of experience",
    ]);
    const notBlocking = describeWith({ rules: [fail("MIN_CGPA", "FAIL", false)] }, [], rules);
    expect(notBlocking.notMet).toEqual([]);
  });

  it("asks for a missing fact, and never says why a person has to look", () => {
    const result = describeWith({ group: "NEEDS_LOOK", rules: [fail("MIN_CGPA", "UNKNOWN")], marks: [mark("SQL", 0)] }, ["SQL"]);
    expect(result).toEqual({ outcome: "CHECKING", shown: [], unclear: [], notMet: [], missingFacts: ["CGPA"] });
  });
});
