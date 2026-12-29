import { runRepository } from "@/lib/db/repositories/runRepository";
import { runResultRepository } from "@/lib/db/repositories/runResultRepository";
import { studentStandingRepository } from "@/lib/db/repositories/studentStandingRepository";
import { userRepository } from "@/lib/db/repositories/userRepository";
import { ApiError } from "@/lib/http/errors";
import { countRequirements, findLosses, type Losses, type RequirementCount } from "@/lib/results/losses";
import { ruleWords } from "@/lib/results/words";
import type { Rule, RuleType } from "@/lib/schemas/checklist";
import { findRecords } from "@/lib/services/jobService";
import { findContext } from "@/lib/services/resultService";
import { findUnsettled } from "@/lib/services/settlementService";
import { findWhatIf, type WhatIf } from "@/lib/services/whatIfService";

export interface WhyView {
  runId: string;
  checklistVersion: number;
  /** The checklist was changed after this run, so a new run would use other rules. */
  isOutdated: boolean;
  usesAi: boolean;
  finishedAt: Date | null;
  /** Everyone in the run, and everyone available now. The losses and the good matches add up to it. */
  total: number;
  eligible: number;
  losses: Losses;
  rules: { type: RuleType; words: string }[];
  /** The loss that cost the most, or null when nobody was lost. */
  mostCostly: { loss: LossName; rule: RuleType | null; students: number } | null;
  requirements: RequirementCount[];
  /** Null when it could not be worked out right now. */
  changes: WhatIf | null;
  /** Students in Needs a look whom nobody has settled. Up to this many more could be good. */
  toSettle: string[];
  /** Facts the officer can send to the company. */
  note: string[];
  /** Every student named above. */
  names: Record<string, string>;
}

type LossName = Exclude<keyof Losses, "byRule" | "good"> | "rule";

/** Why this job got so few, or so many, good matches. From its newest finished run. */
export async function getWhy(jobId: string, officerId: string): Promise<WhyView> {
  const { job } = await findRecords(jobId);
  const [run] = await runRepository.findNewest([jobId], ["DONE"]);
  const context = run && (await findContext(run));
  if (!context) throw new ApiError("CONFLICT", "This job has no finished run yet. Start matching first.");

  const { items, rules } = context.checklist;
  const [results, available, unsettled, changes] = await Promise.all([
    runResultRepository.listCounted(run._id),
    studentStandingRepository.listAvailable(),
    findUnsettled([run]),
    findWhatIf(run._id, officerId),
  ]);
  const losses = findLosses(results, available, rules);
  const eligible = losses.good.length + losses.tooLow.length + losses.needsLook.length;
  return {
    runId: run._id,
    checklistVersion: run.checklistVersion,
    isOutdated: job.checklistVersion !== run.checklistVersion,
    usesAi: run.usesAi ?? false,
    finishedAt: run.finishedAt ?? null,
    total: totalOf(losses),
    eligible,
    losses,
    rules: rules.map((rule) => ({ type: rule.type, words: ruleWords(rule) })),
    mostCostly: findMostCostly(losses),
    requirements: countRequirements(items, results, context.settings.read.unclearBelow),
    changes,
    toSettle: (unsettled.get(run._id) ?? []).map(({ studentId }) => studentId),
    note: writeNote({ eligible, good: losses.good.length, rules, changes }),
    names: await namesOf(results.map(({ studentId }) => studentId), available),
  };
}

const totalOf = ({ byRule, ...lists }: Losses): number =>
  [...Object.values(lists), ...byRule.map(({ students }) => students)].reduce((sum, students) => sum + students.length, 0);

function findMostCostly({ byRule, noResume, notMatched, severalRules, needsLook, tooLow }: Losses): WhyView["mostCostly"] {
  const others = Object.entries({ noResume, notMatched, severalRules, needsLook, tooLow }) as [LossName, string[]][];
  const all = [
    ...byRule.map(({ rule, students }) => ({ loss: "rule" as const, rule, students: students.length })),
    ...others.map(([loss, students]) => ({ loss, rule: null, students: students.length })),
  ];
  const worst = all.reduce((most, next) => (next.students > most.students ? next : most));
  return worst.students > 0 ? worst : null;
}

async function namesOf(matched: string[], available: { id: string; name: string }[]): Promise<Record<string, string>> {
  const known = Object.fromEntries(available.map(({ id, name }) => [id, name]));
  const others = await userRepository.findByIds(matched.filter((id) => !(id in known)));
  return { ...known, ...Object.fromEntries(others.map(({ _id, name }) => [_id, name])) };
}

interface NoteFacts {
  eligible: number;
  good: number;
  rules: Rule[];
  changes: WhatIf | null;
}

/** At most three lines that a company can check. They hold numbers only, never a student. */
export function writeNote({ eligible, good, rules, changes }: NoteFacts): string[] {
  const cutoff = rules.find((rule) => rule.type === "MIN_CGPA" && rule.blocking);
  const lower = changes?.rules.find(({ rule }) => rule === "MIN_CGPA");
  const branch = changes?.rules.filter(({ rule }) => rule === "BRANCH").reduce<WhatIf["rules"][number] | null>(
    (best, next) => (best && best.eligible >= next.eligible ? best : next),
    null,
  );
  const start = cutoff?.type === "MIN_CGPA" ? `At CGPA ${cutoff.value}, ${students(eligible)} can apply.` : `${students(eligible)} can apply.`;
  return [
    lower ? `${start} At ${lower.value}, ${eligible + lower.eligible} could.` : start,
    ...(branch ? [`If ${branch.value} students could apply too, that would add ${branch.eligible}.`] : []),
    ...(eligible > 0 ? [`Good matches for the job description: ${good} of ${eligible}.`] : []),
  ];
}

const students = (count: number) => (count === 1 ? "1 student" : `${count} students`);
