import type { ChecklistItem, RuleType } from "@/lib/schemas/checklist";
import type { Group } from "@/lib/schemas/run";
import type { ItemMark, RunResult, ViewSettings } from "@/lib/schemas/runResult";
import type { ShortlistEntry } from "@/lib/schemas/shortlist";
import { failedTypes, isGood } from "@/lib/results/losses";
import { answerOf, coreItems, levelOf, type Level, type MarkAnswer } from "@/lib/results/marks";

/** What one student's results in several jobs have in common (buildPlan.md section 8.5, O10). */

export interface MissingItem {
  itemId: string;
  text: string;
  level: Level;
  answer: MarkAnswer["answer"];
}

/** How a job ended for the student, before any shortlist. CLOSE: Partial, with one core requirement short. */
export type Outcome = "GOOD" | "CLOSE" | "TOO_LOW" | "NEEDS_LOOK" | "BLOCKED";

export interface JobStanding {
  outcome: Outcome;
  /** The rules that shut the student out. */
  blockedBy: RuleType[];
  /** What the resume does not show in use, core first. */
  missing: MissingItem[];
  shortlist: Pick<ShortlistEntry, "stage" | "stoppedBy"> | null;
}

export type MainReason =
  | "PLACED"
  | "SHORTLISTED"
  | "NO_RESUME"
  | "NOT_MATCHED"
  | "BLOCKED_BY_RULES"
  | "LISTED_WITHOUT_PROOF"
  | "SKILLS_NOT_SHOWN"
  | "NEEDS_LOOK"
  | "GOOD_BUT_NOT_CHOSEN";

const LEVELS: Level[] = ["CORE", "MUST", "NICE"];

const isUsed = ({ chances }: ItemMark, usedFrom: number) => chances !== null && chances.a + chances.b >= usedFrom;

export function outcomeOf(group: Group, items: ChecklistItem[], marks: ItemMark[], usedFrom: number): Outcome {
  if (group === "NOT_ELIGIBLE") return "BLOCKED";
  if (group === "NEEDS_LOOK") return "NEEDS_LOOK";
  if (isGood(group)) return "GOOD";
  const markOf = new Map(marks.map((mark) => [mark.itemId, mark]));
  const short = coreItems(items).filter(({ id }) => {
    const mark = markOf.get(id);
    return !mark || !isUsed(mark, usedFrom);
  });
  return group === "PARTIAL" && short.length === 1 ? "CLOSE" : "TOO_LOW";
}

export function standingIn(
  result: Pick<RunResult, "group" | "marks" | "rules">,
  items: ChecklistItem[],
  settings: ViewSettings,
  shortlist: JobStanding["shortlist"],
): JobStanding {
  const usedFrom = settings.groups.strongCoreUsed;
  const itemOf = new Map(items.map((item) => [item.id, item]));
  const missing = result.marks.flatMap((mark) => {
    const item = itemOf.get(mark.itemId);
    if (!item || isUsed(mark, usedFrom)) return [];
    return [{ itemId: item.id, text: item.text, level: levelOf(item), answer: answerOf(mark, settings.read.unclearBelow).answer }];
  });
  return {
    outcome: outcomeOf(result.group, items, result.marks, usedFrom),
    blockedBy: failedTypes(result.rules) as RuleType[],
    missing: missing.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level)),
    shortlist,
  };
}

/** One reason, the one that explains the most jobs. */
export function findMainReason(jobs: JobStanding[], hasResume: boolean): MainReason {
  const entries = jobs.flatMap(({ shortlist }) => shortlist ?? []);
  if (entries.some(({ stage }) => stage === "ACCEPTED")) return "PLACED";
  if (entries.length > 0) return "SHORTLISTED";
  if (!hasResume) return "NO_RESUME";
  if (jobs.length === 0) return "NOT_MATCHED";

  const count = (...outcomes: Outcome[]) => jobs.filter(({ outcome }) => outcomes.includes(outcome)).length;
  const reasons: [MainReason, number][] = [
    ["BLOCKED_BY_RULES", count("BLOCKED")],
    [skillReason(jobs), count("CLOSE", "TOO_LOW")],
    ["NEEDS_LOOK", count("NEEDS_LOOK")],
    ["GOOD_BUT_NOT_CHOSEN", count("GOOD")],
  ];
  return reasons.reduce((most, next) => (next[1] > most[1] ? next : most))[0];
}

/** Whether most must-haves that fell short are at least named in the resume. */
function skillReason(jobs: JobStanding[]): MainReason {
  const short = jobs
    .filter(({ outcome }) => outcome === "CLOSE" || outcome === "TOO_LOW")
    .flatMap(({ missing }) => missing.filter(({ level }) => level !== "NICE"));
  const listed = short.filter(({ answer }) => answer === "LISTED").length;
  return listed > 0 && listed * 2 >= short.length ? "LISTED_WITHOUT_PROOF" : "SKILLS_NOT_SHOWN";
}

/** CGPA cutoffs that alone shut the student out, lowest first. `jobs` counts everything open at that CGPA. */
export function findCutoffs(cutoffs: number[]): { cgpa: number; jobs: number }[] {
  return [...new Set(cutoffs)]
    .sort((a, b) => a - b)
    .map((cgpa) => ({ cgpa, jobs: cutoffs.filter((cutoff) => cutoff <= cgpa).length }));
}
