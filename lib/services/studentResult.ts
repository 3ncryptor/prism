import type { ChecklistItem, Rule, RuleType } from "@/lib/schemas/checklist";
import type { OwnResult } from "@/lib/schemas/studentResult";

/** CHECKING: a person still has to look. Why is told to the officer only. */
export type Outcome = "STRONG" | "GOOD" | "PARTIAL" | "FEW" | "CHECKING" | "NOT_ELIGIBLE";

/** One published result as its student sees it. No number and no other student is in it. */
export interface StudentResult {
  outcome: Outcome;
  shown: { text: string; where: string | null }[];
  /** What isn't clear, together by what would help. */
  unclear: { help: string; items: string[] }[];
  /** Rules that the student does not meet, with their value. */
  notMet: string[];
  /** Facts the student has not given. */
  missingFacts: string[];
}

/** A mark from here on counts as shown. The same line as `good_core_min` in ai/prism/models/settings.py. */
const SHOWN_FROM = 0.5;
const LISTED = "You listed it. Add where you used it.";
const PARTLY = "Only part of it shows. Say more about what you did.";
const ABSENT = "Not found in your resume. If you have done it, add it.";

const FACTS: Partial<Record<RuleType, string>> = { MIN_CGPA: "CGPA", BRANCH: "branch", BATCH: "year of graduation" };

export function describeResult(
  result: Pick<OwnResult, "group" | "rules" | "marks">,
  checklist: { items: ChecklistItem[]; rules: Rule[] },
  titles: ReadonlyMap<string, string>,
): StudentResult {
  const outcome = result.group === "NEEDS_LOOK" ? "CHECKING" : result.group;
  const blocking = result.rules.filter((check) => check.blocking);
  const failed = blocking.filter((check) => check.result === "FAIL").map(({ rule }) => rule);
  const unknown = blocking.filter((check) => check.result === "UNKNOWN").map(({ rule }) => rule);

  return {
    outcome,
    notMet: checklist.rules.filter(({ type }) => failed.includes(type)).map(describeRule),
    missingFacts: unknown.flatMap((rule) => FACTS[rule as RuleType] ?? []),
    ...(outcome === "NOT_ELIGIBLE" ? { shown: [], unclear: [] } : sortItems(result, checklist.items, titles)),
  };
}

function sortItems(
  { group, marks }: Pick<OwnResult, "group" | "marks">,
  items: ChecklistItem[],
  titles: ReadonlyMap<string, string>,
): Pick<StudentResult, "shown" | "unclear"> {
  const checked = items.flatMap((item) => {
    const mark = marks.find(({ itemId }) => itemId === item.id);
    // Nobody read this requirement, so there is nothing true to say about it.
    return mark?.chances ? [{ text: item.text, ...mark, listed: mark.chances.d }] : [];
  });
  const isShown = ({ mark }: { mark: number }) => mark >= SHOWN_FROM;
  const helpFor = ({ mark, listed }: { mark: number; listed: number }) => (listed >= 0.5 ? LISTED : mark > 0 ? PARTLY : ABSENT);
  const gaps = checked.filter((item) => !isShown(item));

  return {
    shown: checked.filter(isShown).map(({ text, proofItemId }) => ({ text, where: titles.get(proofItemId ?? "") ?? null })),
    // A resume that a person still has to read may hold more than these marks say.
    unclear:
      group === "NEEDS_LOOK"
        ? []
        : [LISTED, PARTLY, ABSENT]
            .map((help) => ({ help, items: gaps.filter((item) => helpFor(item) === help).map(({ text }) => text) }))
            .filter((part) => part.items.length > 0),
  };
}

function describeRule(rule: Rule): string {
  switch (rule.type) {
    case "MIN_CGPA":
      return `Needs CGPA ${rule.value} or more`;
    case "BRANCH":
      return `Open to ${joinOr(rule.anyOf)} students`;
    case "BATCH":
      return `Open to students graduating in ${joinOr(rule.anyOf.map(String))}`;
    case "MIN_EXPERIENCE_MONTHS":
      return `Needs ${rule.value} ${rule.value === 1 ? "month" : "months"} of experience`;
  }
}

const joinOr = (names: string[]) => new Intl.ListFormat("en", { type: "disjunction" }).format(names);
