import type { RunWarning } from "@/lib/schemas/run";
import type { RunView } from "@/lib/services/runService";

/** What a run is doing, in one sentence. */
export function progressWords({ stage }: Pick<RunView, "stage">): string {
  switch (stage) {
    case "STARTING":
      return "Comparing every resume with the checklist.";
    case "RANKING":
      return "Putting students in order.";
    case "DONE":
      return "Finished.";
    case "FAILED":
      return "This run stopped before it finished.";
  }
}

export const isWorking = ({ stage }: Pick<RunView, "stage">): boolean => stage !== "DONE" && stage !== "FAILED";

/** Something odd about the whole run. No mark changes because of it. */
export const WARNING_WORDS: Record<RunWarning, string> = {
  MANY_FLAGGED: "More resumes than usual have hidden text or a message to the reader. Start with the group \"Needs a look\".",
  MARKS_CHANGED: "The marks of this run differ from the last runs more than usual. Check a few against their quotes.",
  UNCLEAR_CHANGED: "The share of unclear answers differs from the last runs more than usual. Check a few against their quotes.",
};
