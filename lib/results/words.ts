import type { Rule } from "@/lib/schemas/checklist";
import type { Stage, StopReason } from "@/lib/schemas/shortlist";
import type { PlacementStatus } from "@/lib/schemas/placement";
import type { Group } from "@/lib/schemas/run";
import type { MarkAnswer } from "@/lib/results/marks";
import type { ItemMark, ResultNote } from "@/lib/schemas/runResult";

/** The words for results. The screens and the export both use these, so they can't differ. */

export const GROUP_NAMES: Record<Group, string> = {
  STRONG: "Strong",
  GOOD: "Good",
  PARTIAL: "Partial",
  FEW: "Few matches",
  NEEDS_LOOK: "Needs a look",
  NOT_ELIGIBLE: "Not eligible",
};

export const PLACEMENT_NAMES: Record<PlacementStatus, string> = { PLACED: "Placed", IN_PROCESS: "In process", NOT_PLACED: "Not placed" };

export type Confidence = "HIGH" | "MEDIUM" | "LOW";
export const STAGE_NAMES: Record<Stage, string> = { SENT: "Sent", INTERVIEWED: "Interviewed", OFFER: "Offer", ACCEPTED: "Accepted" };

export const REASON_NAMES: Record<StopReason, string> = {
  TEST: "After the test",
  INTERVIEW_DEPTH: "Interview, not enough depth",
  COMMUNICATION: "Interview, communication",
  WITHDREW: "Student withdrew",
  ROLE_FILLED: "Role already filled",
  OTHER: "Another reason",
};

export const CONFIDENCE_NAMES: Record<Confidence, string> = { HIGH: "High", MEDIUM: "Medium", LOW: "Low" };

/** Core requirements with proof of use. */
export interface CoreCount {
  used: number;
  total: number;
  /** Only AI could tell, and it did not read this resume. */
  unchecked: number;
}

export function coreWords({ used, total, unchecked }: CoreCount): string {
  return `${used} of ${total}${unchecked > 0 ? `, ${unchecked} not checked` : ""}`;
}

export const NOTE_WORDS: Record<ResultNote, string> = {
  HIDDEN_TEXT: "This PDF has text that people can't see, such as white or tiny letters. Prism left it out.",
  MESSAGE_TO_READER: "This resume tells its reader how to judge it. Prism doesn't follow such orders, but check the marks yourself.",
  MANY_TOOLS: "One entry names many of the skills this job asks for in a few words. Check that they were really used.",
  DETAILS_LEFT: "Personal details could not be removed, so this resume was not sent to AI. Its marks come from code alone.",
  READING_FAILED: "AI could not read this resume. Its marks come from code alone.",
  DELETED: "The student deleted this resume, or its saved copy is damaged. Its quotes are gone.",
};

const list = new Intl.ListFormat("en-GB", { type: "disjunction" });
const either = (values: (string | number)[]) => list.format(values.map(String));

/** What a rule asks for, as in "This job asks for ...". */
export function ruleWords(rule: Rule): string {
  switch (rule.type) {
    case "MIN_CGPA":
      return `a CGPA of ${rule.value} or more`;
    case "BATCH":
      return `graduation in ${either(rule.anyOf)}`;
    case "BRANCH":
      return `the branch ${either(rule.anyOf)}`;
    case "MIN_EXPERIENCE_MONTHS":
      return `${rule.value} ${rule.value === 1 ? "month" : "months"} of experience`;
  }
}

/** The student's side of a rule. */
export const FACT_NAMES: Record<Rule["type"], string> = {
  MIN_CGPA: "CGPA",
  BATCH: "Graduation year",
  BRANCH: "Branch",
  MIN_EXPERIENCE_MONTHS: "Experience",
};

const ANSWER_WORDS = {
  RESULT: "Used, with a result",
  USED: "Used",
  RELATED: "Related skill used",
  LISTED: "Only listed",
  NOT_SHOWN: "Not shown",
  NOT_CHECKED: "Not checked",
} as const;

/** What a resume shows of one requirement. It is about the resume, never about the student. */
export function markWords({ answer, closest, basis }: MarkAnswer & Pick<ItemMark, "basis">): string {
  if (answer !== "UNCLEAR") return ANSWER_WORDS[answer];
  // Without AI, this is a requirement with several skills of which the resume shows some.
  if (basis === "CODE_ONLY") return "Partly shown";
  return closest ? `Unclear, perhaps ${ANSWER_WORDS[closest].toLowerCase()}` : "Unclear";
}
