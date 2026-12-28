import type { Rule } from "@/lib/schemas/checklist";
import type { RuleCheck, RunResult } from "@/lib/schemas/runResult";
import { FACT_NAMES, NOTE_WORDS, ruleWords } from "@/lib/results/words";
import { isWaitingForAi } from "@/lib/results/marks";

const ruleOf = (check: RuleCheck, rules: Rule[]) => rules.find(({ type }) => type === check.rule);

/** The rules that shut a student out, such as "a CGPA of 8 or more". */
export function failedRules(checks: RuleCheck[], rules: Rule[]): string[] {
  return checks.flatMap((check) => {
    const rule = check.blocking && check.result === "FAIL" && ruleOf(check, rules);
    return rule ? [ruleWords(rule)] : [];
  });
}

/** Everything a person should know before trusting this result, one sentence each. */
export function reasonsToLook(result: Pick<RunResult, "group" | "score" | "rules" | "notes" | "resumes" | "resumeId">, rules: Rule[], isDone: boolean): string[] {
  const unknown = result.rules.flatMap((check) => {
    const rule = check.blocking && check.result === "UNKNOWN" && ruleOf(check, rules);
    return rule ? [`${FACT_NAMES[rule.type]} is not known. This job asks for ${ruleWords(rule)}. Unknown never counts as a no.`] : [];
  });
  const reasons = [...unknown, ...result.notes.map((note) => NOTE_WORDS[note])];
  if (isDone && isWaitingForAi(result)) reasons.push("The run ended before AI read this resume. Its marks come from code alone.");
  if (result.group === "NEEDS_LOOK" && result.score === null) {
    reasons.push("None of the requirements can be checked without AI, so a person has to read this resume.");
  }
  return reasons;
}
