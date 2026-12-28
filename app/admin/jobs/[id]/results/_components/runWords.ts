import { campusTime } from "@/lib/format/campusTime";
import type { RunWarning } from "@/lib/schemas/run";
import type { RunView } from "@/lib/services/runService";

/** What a run is doing, in one sentence. */
export function progressWords({ stage, reading, usesAi }: Pick<RunView, "stage" | "reading" | "usesAi">): string {
  switch (stage) {
    case "STARTING":
      return "Comparing every resume with the checklist.";
    case "READING":
      return usesAi === false
        ? "Marking resumes by skill names."
        : `Reading ${Math.min(reading.read + reading.notRead + 1, reading.total)} of ${reading.total}, best matches first.`;
    case "RANKING":
      return "Putting students in order.";
    case "DONE":
      return "Finished.";
    case "FAILED":
      return "This run stopped before it finished.";
  }
}

/** Why a run stands still, and until when. */
export function pauseWords({ reason, until }: NonNullable<RunView["pause"]>, now: Date): string {
  const time = campusTime(until, now);
  switch (reason) {
    case "LIMIT":
      return `Today's free AI limit is used up. Prism goes on by itself at ${time}.`;
    case "BUSY":
      return `The AI is busy. Prism tries again at ${time}.`;
    case "AI_DOWN":
      return `The AI does not answer. Prism tries again at ${time}.`;
    case "AI_CHECK":
      return `Prism paused itself: the AI got a test question wrong. No student is read until it is right again. Prism tries again at ${time}.`;
  }
}

export const isWorking = ({ stage }: Pick<RunView, "stage">): boolean => stage !== "DONE" && stage !== "FAILED";

/** Something odd about the whole run. No mark changes because of it. */
export const WARNING_WORDS: Record<RunWarning, string> = {
  MANY_FLAGGED: "More resumes than usual have hidden text or a message to the reader. Start with the group \"Needs a look\".",
  MARKS_CHANGED: "The marks of this run differ from the last runs more than usual. Check a few against their quotes.",
  UNCLEAR_CHANGED: "The share of unclear answers differs from the last runs more than usual. Check a few against their quotes.",
};
