import type { ChecklistItem, Rule, RuleType } from "@/lib/schemas/checklist";
import type { Group } from "@/lib/schemas/run";
import type { ItemMark, RuleCheck } from "@/lib/schemas/runResult";
import { answerOf, levelOf, type Level, type MarkAnswer } from "@/lib/results/marks";

/** Where the students of one job were lost (buildPlan.md section 8.5, O11). Nothing here changes a result. */

/** As much of a result as it takes to count it. */
export interface CountedResult {
  studentId: string;
  group: Group;
  rules: RuleCheck[];
  marks: ItemMark[];
}

/** Lists of student IDs, so that every number opens exactly the students it counts. */
export interface Losses {
  noResume: string[];
  /** They have a resume, and came after the run or were not available then. */
  notMatched: string[];
  /** Shut out by this rule alone. In the order of the checklist. */
  byRule: { rule: RuleType; students: string[] }[];
  severalRules: string[];
  needsLook: string[];
  /** Partial and Few: they may apply, and their marks are too low. */
  tooLow: string[];
  good: string[];
}

export const isGood = (group: Group): boolean => group === "STRONG" || group === "GOOD";

export const failedTypes = (checks: RuleCheck[]): string[] =>
  checks.filter(({ blocking, result }) => blocking && result === "FAIL").map(({ rule }) => rule);

/** Every student is in exactly one list, so the lists add up to everyone. */
export function findLosses(results: CountedResult[], available: { id: string; hasResume: boolean }[], rules: Rule[]): Losses {
  const matched = new Set(results.map(({ studentId }) => studentId));
  const outside = available.filter(({ id }) => !matched.has(id));
  const idsOf = (found: { studentId: string }[]) => found.map(({ studentId }) => studentId);
  const shutOut = results
    .filter(({ group }) => group === "NOT_ELIGIBLE")
    .map(({ studentId, rules: checks }) => ({ studentId, failed: failedTypes(checks) }));
  const blocking = rules.filter((rule) => rule.blocking).map(({ type }) => type);
  const byRule = blocking.map((rule) => ({
    rule,
    students: idsOf(shutOut.filter(({ failed }) => failed.length === 1 && failed[0] === rule)),
  }));
  const counted = new Set(byRule.flatMap(({ students }) => students));
  return {
    noResume: outside.filter(({ hasResume }) => !hasResume).map(({ id }) => id),
    notMatched: outside.filter(({ hasResume }) => hasResume).map(({ id }) => id),
    byRule,
    severalRules: idsOf(shutOut.filter(({ studentId }) => !counted.has(studentId))),
    needsLook: idsOf(results.filter(({ group }) => group === "NEEDS_LOOK")),
    tooLow: idsOf(results.filter(({ group }) => group === "PARTIAL" || group === "FEW")),
    good: idsOf(results.filter(({ group }) => isGood(group))),
  };
}

type AnswerCounts = Record<MarkAnswer["answer"], number>;

export interface RequirementCount {
  itemId: string;
  text: string;
  level: Level;
  /** Students who may apply, by what their resume shows of this requirement. */
  answers: AnswerCounts;
}

const NO_ANSWERS: AnswerCounts = { RESULT: 0, USED: 0, RELATED: 0, LISTED: 0, NOT_SHOWN: 0, UNCLEAR: 0, NOT_CHECKED: 0 };

export function countRequirements(items: ChecklistItem[], results: CountedResult[], unclearBelow: number): RequirementCount[] {
  const answers = results.flatMap(({ marks }) => marks.map((mark) => ({ itemId: mark.itemId, answer: answerOf(mark, unclearBelow).answer })));
  const byItem = Map.groupBy(answers, ({ itemId }) => itemId);
  return items.map((item) => ({
    itemId: item.id,
    text: item.text,
    level: levelOf(item),
    answers: (byItem.get(item.id) ?? []).reduce<AnswerCounts>(
      (counts, { answer }) => ({ ...counts, [answer]: counts[answer] + 1 }),
      NO_ANSWERS,
    ),
  }));
}
