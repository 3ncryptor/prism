import type { ResumeReview } from "@/lib/schemas/resume";

type Kind = Extract<ResumeReview, { state: "READY" }>["points"][number]["kind"];

export const KINDS: Record<Kind, string> = {
  UNCLEAR_WORK: "It isn't clear what you did",
  OWN_PART: "Your own part isn't clear",
  NO_RESULT: "No result",
  EMPTY_WORDS: "Anyone could write this line",
  LANGUAGE: "Hard to read",
};

/** "Built [your part] in React" as its parts, so the blanks can stand out. */
export function splitBlanks(example: string): { text: string; isBlank: boolean }[] {
  return example
    .split(/(\[[^\]]+\])/)
    .filter((part) => part !== "")
    .map((part) => (/^\[.+\]$/.test(part) ? { text: part.slice(1, -1), isBlank: true } : { text: part, isBlank: false }));
}
