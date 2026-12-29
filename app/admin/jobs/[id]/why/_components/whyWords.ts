import { FACT_NAMES } from "@/lib/results/words";
import type { WhyView } from "@/lib/services/whyService";

type LossName = NonNullable<WhyView["mostCostly"]>["loss"];

/** How each loss is named in a list. A rule has its own words. */
export const LOSS_NAMES: Record<Exclude<LossName, "rule">, string> = {
  noResume: "No resume in use",
  notMatched: "Not in this match: they came later or were away",
  severalRules: "Shut out by more than one rule",
  needsLook: "Need a look from you",
  tooLow: "May apply, but their resume shows too little",
};

const COSTS: Record<Exclude<LossName, "rule">, string> = {
  noResume: "Most were lost because they have no resume in use.",
  notMatched: "Most of the others came after this match, so match again.",
  severalRules: "Most were shut out by more than one rule.",
  needsLook: "Most of the others wait for a look from you.",
  tooLow: "Most of the others show too little of the criteria in their resume.",
};

export function headline({ losses, total, mostCostly }: Pick<WhyView, "losses" | "total" | "mostCostly">): string {
  const good = losses.good.length;
  const start = `${good} good ${good === 1 ? "match" : "matches"} from ${total} ${total === 1 ? "student" : "students"}.`;
  if (!mostCostly) return start;
  const { loss, rule } = mostCostly;
  return `${start} ${loss !== "rule" ? COSTS[loss] : `The rule on ${FACT_NAMES[rule!].replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase())} cost the most.`}`;
}
